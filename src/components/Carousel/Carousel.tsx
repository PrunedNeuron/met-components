import { useState } from "react";
import styles from "./Carousel.css?inline";

export type Slide = { src: string; caption?: string };

export type CarouselProps = {
  // r2wc maps this to a "json" prop, so on the wiki page it's written as a
  // stringified JSON attribute - see src/register.ts
  slides: Slide[];
};

export function Carousel({ slides }: CarouselProps) {
  const [index, setIndex] = useState(0);
  if (!slides?.length) return null;
  const slide = slides[index];

  return (
    <>
      <style>{styles}</style>
      <div className="carousel">
        <div className="track">
          <img src={slide.src} alt={slide.caption ?? ""} />
        </div>
        <div className="controls">
          {slides.map((s, i) => (
            <button
              key={s.src}
              type="button"
              className="dot"
              data-active={i === index}
              aria-label={`Slide ${i + 1}`}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>
      </div>
    </>
  );
}
