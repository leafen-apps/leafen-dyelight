// The little bottle a solved day leaves on the shelf: its shape is the day of
// the week's, its water the day's colour, its light how few pours it took.
import { HUES } from "./scene/scene.js";

const pictures = {};
const shapes = [        // till the drawn ones are here, and where one can't be read
  "M19 6h10v9c7 3 10 9 10 16 0 9-6 15-15 15S9 40 9 31c0-7 3-13 10-16z", "M18 6h12v10l9 22c1 5-2 8-6 8H15c-4 0-7-3-6-8l9-22z", "M19 6h10v8h8v32H11V14h8z",
  "M20 6h8v10l9 6v18l-13 6-13-6V22l9-6z", "M19 6h10v6c5 2 5 7 3 11 5 3 7 7 7 12 0 7-6 11-15 11S9 42 9 35c0-5 2-9 7-12-2-4-2-9 3-11z", "M20 6h8v9l13 16-17 15L7 31l13-16z", "M20 5h8v8c10 3 14 10 14 17 0 9-8 16-18 16S6 39 6 30c0-7 4-14 14-17z",
];
const hex = (colour) => `#${(HUES[colour] ?? HUES.W).toString(16).padStart(6, "0")}`;

export function drawBottle(place, { weekday, colour, lights }) {
  const show = () => {
    const image = pictures[weekday];
    if (!image?.naturalWidth) {
      const strong = lights > 0 ? 0.55 + 0.15 * lights : 0.12;
      place.innerHTML = `<svg viewBox="0 0 48 52"><defs><radialGradient id="g${weekday}${colour}${lights}" cx=".4" cy=".6" r=".7"><stop offset="0" stop-color="#fff" stop-opacity="${strong}"/><stop offset=".35" stop-color="${hex(colour)}" stop-opacity="${strong}"/><stop offset="1" stop-color="${hex(colour)}" stop-opacity="${strong * 0.6}"/></radialGradient></defs><path d="${shapes[weekday]}" fill="url(#g${weekday}${colour}${lights})" stroke="rgba(220,240,240,.7)" stroke-width="1.6"/><path d="M18 5h12" stroke="rgba(230,245,245,.9)" stroke-width="3" stroke-linecap="round"/></svg>`;
      return;
    }
    const canvas = document.createElement("canvas"), ratio = Math.min(devicePixelRatio || 1, 3);
    const wide = (place.clientWidth || 48) * ratio, high = (place.clientHeight || 52) * ratio;
    canvas.width = wide; canvas.height = high;
    const pen = canvas.getContext("2d"), size = Math.min(wide / image.naturalWidth, high / image.naturalHeight) * 0.98;
    const w = image.naturalWidth * size, h = image.naturalHeight * size, x = (wide - w) / 2, y = high - h;
    pen.imageSmoothingQuality = "high";
    pen.drawImage(image, x, y, w, h);
    // The milk white water takes the day's colour; glass and lights stay as they are drawn.
    pen.globalCompositeOperation = "multiply"; pen.fillStyle = hex(colour); pen.globalAlpha = lights > 0 ? 1 : 0.5; pen.fillRect(x, y, w, h);
    pen.globalCompositeOperation = "screen"; pen.globalAlpha = 0.10 + 0.13 * lights;
    const glow = pen.createRadialGradient(wide * 0.45, y + h * 0.62, 0, wide * 0.5, y + h * 0.62, w * 0.5); glow.addColorStop(0, "#fff"); glow.addColorStop(0.5, hex(colour)); glow.addColorStop(1, "transparent"); pen.fillStyle = glow; pen.fillRect(x, y, w, h);
    pen.globalAlpha = 1; pen.globalCompositeOperation = "destination-in"; pen.drawImage(image, x, y, w, h);
    pen.globalCompositeOperation = "source-over";
    if (lights === 0) canvas.style.opacity = ".45";
    if (lights === 3) canvas.style.filter = `drop-shadow(0 0 7px ${hex(colour)})`;
    place.replaceChildren(canvas);
  };
  show();
  if (!pictures[weekday]) { const image = pictures[weekday] = new Image(); image.src = `./art/day-${weekday + 1}.webp`; }
  if (!pictures[weekday].complete) pictures[weekday].addEventListener("load", show, { once: true });
}
