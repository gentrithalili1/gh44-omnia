// Draws the Omnia icons' stroked art once per pixel size. The masters in
// gh44-omnia/mods/gh44-agents/icons/omnia/*.svg are the source (16-unit box, strokes at the 18px
// weight); each one with strokes gets icons/omnia/<px>/<name>.svg with its stroke widths scaled by
// 18/px, so a stroke draws as wide at every size: Herdr's svg renderer ignores non-scaling-stroke.
// Run after editing a master: node tools/size-omnia-icons.mjs. tests/crew.test.js checks the output.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const OMNIA_ICON_DIR = fileURLToPath(new URL("../gh44-omnia/mods/gh44-agents/icons/omnia/", import.meta.url));
// The same sizes as crew.js's CREW_PX.
export const SIZES = [10, 12, 14, 16, 18, 20, 22, 24, 26, 28];
const REF_PX = 18;

// A master has strokes when one of its shapes isn't drawn with stroke="none".
/** @param {string} text */
export const isStroked = (text) => {
  const body = text.replace(/^<svg[^>]*>/, "");
  const shapes = (body.match(/<(circle|path|rect|ellipse)\b/g) ?? []).length;
  return (body.match(/stroke="none"/g) ?? []).length < shapes;
};

// A master at a pixel size: every stroke width scaled by 18/px.
/** @param {{ text: string, px: number }} params */
export const getSizedSvg = ({ text, px }) =>
  text.replace(/stroke-width="([\d.]+)"/g, (_m, w) => `stroke-width="${+(+w * REF_PX / px).toFixed(3)}"`);

// The masters: name and text.
export const readMasters = () => readdirSync(OMNIA_ICON_DIR).filter((f) => f.endsWith(".svg"))
  .map((f) => ({ name: f.slice(0, -4), text: readFileSync(`${OMNIA_ICON_DIR}${f}`, "utf8") }));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stroked = readMasters().filter((m) => isStroked(m.text));
  for (const px of SIZES) {
    rmSync(`${OMNIA_ICON_DIR}${px}`, { recursive: true, force: true });
    mkdirSync(`${OMNIA_ICON_DIR}${px}`);
    for (const m of stroked) writeFileSync(`${OMNIA_ICON_DIR}${px}/${m.name}.svg`, getSizedSvg({ text: m.text, px }));
  }
  console.log(`${stroked.length} stroked masters, ${SIZES.length} sizes`);
}
