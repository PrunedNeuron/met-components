// `<met-seo>` is normally consumed by the DokuWiki XHTML renderer and
// omitted from the body. Registering it keeps raw-HTML previews predictable.
import { seoContract } from "../../contracts/seo.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";

defineMetLightElement(seoContract);
