<?php

/**
 * The persistent derivative cache, in DokuWiki's own cache directory:
 *
 *   <cachedir>/metcomponents-img/<aa>/<idhash>/<variant>.<ext>
 *
 * `<idhash>` names the SOURCE (so replacing or deleting a media file purges
 * all its derivatives with one directory removal); `<variant>` hashes
 * source mtime + size, width, format, fidelity and the policy version (so a
 * replaced file or a changed policy never serves a stale derivative, and
 * identical transformations requested by any component or page are one
 * file).
 *
 * Encoding never happens while a page renders: the HTML only names URLs,
 * and the first request for one comes through obtain(). It is atomic (write
 * a temp file, rename), single-flight per variant (flock, never waited on),
 * bounded by a global encode-slot count, and a failure leaves a short-lived
 * marker so a broken source is not retried on every request.
 */
final class metcomponents_image_store
{
    /** How long a failed encode is not retried. */
    private const FAIL_TTL = 3600;

    /** Temp files older than this are leftovers of a crashed request. */
    private const TMP_TTL = 900;

    /** Garbage collection runs at most this often. */
    private const GC_INTERVAL = 3600;

    /** A hit refreshes the file's mtime (the LRU clock) at most this often. */
    private const TOUCH_INTERVAL = 86400;

    public static function root(): string
    {
        global $conf;
        $base = isset($conf['cachedir']) && is_string($conf['cachedir']) && $conf['cachedir'] !== ''
            ? rtrim($conf['cachedir'], '/\\')
            : sys_get_temp_dir();
        return $base . '/metcomponents-img';
    }

    public static function sourceKey(string $id): string
    {
        return substr(sha1($id), 0, 16);
    }

    private static function sourceDir(string $id): string
    {
        $key = self::sourceKey($id);
        return self::root() . '/' . substr($key, 0, 2) . '/' . $key;
    }

    /**
     * Where a derivative lives (whether or not it exists yet).
     *
     * @param array{id: string, mtime: int, size: int} $source
     */
    public static function path(array $source, int $width, string $format, string $fidelity): string
    {
        $variant = substr(sha1(implode('|', [
            metcomponents_image_policy::fingerprint(),
            $source['mtime'],
            $source['size'],
            $width,
            $format,
            $fidelity,
        ])), 0, 20);
        return self::sourceDir($source['id']) . '/' . $variant . '.' . $format;
    }

    /**
     * The derivative's file, encoding it now if it does not exist. Null
     * when there is no usable derivative (no codec, unwritable cache,
     * another request already encoding it, a recent failure): the caller
     * then serves the original through core DokuWiki, so a visitor never
     * gets a broken image.
     *
     * @param array{id: string, file: string, mtime: int, size: int, mime: string} $source
     */
    public static function obtain(array $source, int $width, string $format, string $fidelity): ?string
    {
        $hit = self::hit($source, $width, $format, $fidelity);
        if ($hit !== null) {
            return $hit;
        }
        $path = self::path($source, $width, $format, $fidelity);
        $failed = @filemtime($path . '.fail');
        if ($failed !== false && time() - $failed < self::FAIL_TTL) {
            return null;
        }
        $encoder = metcomponents_image_codecs::encoderFor($format);
        if ($encoder === null || !$encoder->reads($source['mime']) || !self::makeDir(dirname($path))) {
            return null;
        }
        $lock = self::lock($path . '.lock');
        if ($lock === null) {
            return null;
        }
        $slot = self::slot();
        $temp = $path . '.tmp' . getmypid() . bin2hex(random_bytes(3));
        try {
            if ($slot === null) {
                return null;
            }
            if (self::usable($path)) {
                return $path;
            }
            // A fatal (out of memory) cannot be caught: the marker written
            // first keeps that source from crashing every later request.
            @touch($path . '.fail');
            $class = self::contentClass($encoder, $source, dirname($path));
            $spec = metcomponents_image_policy::encoding($format, $class, $fidelity);
            $encoder->encode($source['file'], $temp, $width, $spec);
            if (!self::valid($temp, $format)) {
                throw new RuntimeException('encoder produced an invalid ' . $format);
            }
            self::applyMode($temp);
            if (!@rename($temp, $path)) {
                throw new RuntimeException('could not publish the derivative');
            }
            if (!is_file(dirname($path) . '/source.txt')) {
                @file_put_contents(dirname($path) . '/source.txt', $source['id']);
            }
            @unlink($path . '.fail');
            self::collectAfterResponse();
            return $path;
        } catch (Throwable $e) {
            @unlink($temp);
            @touch($path . '.fail');
            if (class_exists('dokuwiki\\Logger')) {
                \dokuwiki\Logger::error('metcomponents image: ' . $e->getMessage(), $source['id'] . ' ' . $width . ' ' . $format);
            }
            return null;
        } finally {
            if ($slot !== null) {
                flock($slot, LOCK_UN);
                fclose($slot);
            }
            flock($lock['handle'], LOCK_UN);
            fclose($lock['handle']);
            @unlink($lock['path']);
        }
    }

    /**
     * The derivative's file when it already exists, else null - no
     * decoding, no checks beyond the cache key (the fetch hot path).
     *
     * @param array{id: string, mtime: int, size: int} $source
     */
    public static function hit(array $source, int $width, string $format, string $fidelity): ?string
    {
        $path = self::path($source, $width, $format, $fidelity);
        if (!self::usable($path)) {
            return null;
        }
        self::touchIfStale($path);
        return $path;
    }

    /**
     * `photo` or `graphic`, decided once per source version (a sidecar next
     * to its derivatives) instead of once per width and format.
     *
     * @param array{file: string, mime: string, mtime: int} $source
     */
    private static function contentClass(metcomponents_image_encoder $encoder, array $source, string $dir): string
    {
        $sidecar = $dir . '/class.txt';
        $known = explode(':', (string) @file_get_contents($sidecar));
        if (count($known) === 2 && (int) $known[0] === $source['mtime'] && in_array($known[1], ['photo', 'graphic'], true)) {
            return $known[1];
        }
        $class = metcomponents_image_classifier::classify($encoder, $source['file'], $source['mime']);
        self::writeAtomic($sidecar, $source['mtime'] . ':' . $class);
        return $class;
    }

    /** Cache cleanup never delays the visitor whose request caused it. */
    private static function collectAfterResponse(): void
    {
        static $scheduled = false;
        if ($scheduled) {
            return;
        }
        $scheduled = true;
        register_shutdown_function(static function (): void {
            if (function_exists('fastcgi_finish_request')) {
                fastcgi_finish_request();
            }
            self::maybeCollect();
        });
    }

    /** Removes every derivative of one media file (replaced or deleted). */
    public static function purge(string $id): void
    {
        self::removeTree(self::sourceDir($id));
    }

    /**
     * Bounded cleanup: temp files and failure markers past their time,
     * derivatives of media that no longer exists, then least recently used
     * files until the cache fits its size limit. At most once an hour.
     */
    public static function maybeCollect(bool $force = false): void
    {
        $root = self::root();
        $stamp = $root . '/.gc';
        $last = @filemtime($stamp);
        if (!$force && $last !== false && time() - $last < self::GC_INTERVAL) {
            return;
        }
        if (!@touch($stamp)) {
            return;
        }
        $deadline = microtime(true) + 3.0;
        $files = [];
        $total = 0;
        // Start somewhere new each run, so a cache too big to walk within
        // the time budget is still swept completely over a few runs.
        $dirs = glob($root . '/??/*', GLOB_ONLYDIR) ?: [];
        if ($dirs !== []) {
            $start = random_int(0, count($dirs) - 1);
            $dirs = array_merge(array_slice($dirs, $start), array_slice($dirs, 0, $start));
        }
        foreach ($dirs as $dir) {
            if (microtime(true) > $deadline) {
                break;
            }
            $idFile = $dir . '/source.txt';
            $id = is_file($idFile) ? trim((string) @file_get_contents($idFile)) : '';
            if ($id !== '' && function_exists('mediaFN') && !is_file(mediaFN($id))) {
                self::removeTree($dir);
                continue;
            }
            foreach (scandir($dir) ?: [] as $name) {
                $file = $dir . '/' . $name;
                if ($name === '.' || $name === '..' || $name === 'source.txt' || $name === 'class.txt' || !is_file($file)) {
                    continue;
                }
                $age = time() - (int) @filemtime($file);
                $bookkeeping = str_contains($name, '.tmp') || str_ends_with($name, '.fail') || str_ends_with($name, '.lock');
                if ($bookkeeping) {
                    // A young temp file is an encode in progress: never touched.
                    if ($age > (str_ends_with($name, '.fail') ? self::FAIL_TTL : self::TMP_TTL)) {
                        @unlink($file);
                    }
                    continue;
                }
                $size = (int) @filesize($file);
                // Last use is the access time (touchIfStale()); the mtime
                // stays the encode time, which is what HTTP validators see.
                $files[$file] = [max((int) @fileatime($file), (int) @filemtime($file)), $size];
                $total += $size;
            }
            @rmdir($dir);
        }
        $limit = metcomponents_image_policy::cacheMaxBytes();
        if ($total <= $limit) {
            return;
        }
        uasort($files, static fn (array $a, array $b): int => $a[0] <=> $b[0]);
        foreach ($files as $file => [, $size]) {
            if ($total <= $limit * 0.8) {
                break;
            }
            if (@unlink($file)) {
                $total -= $size;
            }
        }
    }

    /** Atomic file write (temp + rename). */
    public static function writeAtomic(string $path, string $data): bool
    {
        if (!self::makeDir(dirname($path))) {
            return false;
        }
        $temp = $path . '.tmp' . getmypid() . bin2hex(random_bytes(3));
        if (@file_put_contents($temp, $data) === false) {
            return false;
        }
        self::applyMode($temp);
        if (!@rename($temp, $path)) {
            @unlink($temp);
            return false;
        }
        return true;
    }

    private static function usable(string $path): bool
    {
        return is_file($path) && filesize($path) > 0;
    }

    private static function valid(string $path, string $format): bool
    {
        $head = @file_get_contents($path, false, null, 0, 16);
        return is_string($head) && metcomponents_image_codecs::looksLike($format, $head);
    }

    /**
     * Marks a derivative as used (the LRU clock) in its ACCESS time: its
     * mtime is the Last-Modified/ETag core sends, which must not change
     * while the bytes do not (or every revalidation becomes a full reply).
     */
    private static function touchIfStale(string $path): void
    {
        clearstatcache(true, $path);
        $mtime = @filemtime($path);
        $atime = @fileatime($path);
        if ($mtime !== false && time() - max((int) $atime, $mtime) > self::TOUCH_INTERVAL) {
            @touch($path, $mtime, time());
        }
    }

    private static function makeDir(string $dir): bool
    {
        if (is_dir($dir)) {
            return is_writable($dir);
        }
        if (function_exists('io_mkdir_p')) {
            return io_mkdir_p($dir) && is_writable($dir);
        }
        return @mkdir($dir, 0775, true) && is_writable($dir);
    }

    private static function applyMode(string $file): void
    {
        global $conf;
        // Core's own file mode (set only when it differs from the umask).
        if (!empty($conf['fperm'])) {
            @chmod($file, (int) $conf['fperm']);
        }
    }

    /** @return array{handle: resource, path: string}|null null when someone else holds it */
    private static function lock(string $path): ?array
    {
        $handle = @fopen($path, 'c');
        if ($handle === false) {
            return null;
        }
        if (!flock($handle, LOCK_EX | LOCK_NB)) {
            fclose($handle);
            return null;
        }
        return ['handle' => $handle, 'path' => $path];
    }

    /** One of the global encode slots, or null when all are busy. @return resource|null */
    private static function slot()
    {
        $root = self::root();
        for ($i = 0, $n = metcomponents_image_policy::maxConcurrentEncodes(); $i < $n; $i++) {
            $handle = @fopen($root . '/.slot' . $i, 'c');
            if ($handle !== false && flock($handle, LOCK_EX | LOCK_NB)) {
                return $handle;
            }
            if ($handle !== false) {
                fclose($handle);
            }
        }
        return null;
    }

    private static function removeTree(string $dir): void
    {
        if (!is_dir($dir)) {
            return;
        }
        foreach (scandir($dir) ?: [] as $name) {
            if ($name !== '.' && $name !== '..') {
                $path = $dir . '/' . $name;
                is_dir($path) && !is_link($path) ? self::removeTree($path) : @unlink($path);
            }
        }
        @rmdir($dir);
    }
}
