// Weather icons drawn in the photo's style: gold sun, grey cloud with a light rim.
const sun = (x, y, r) => `<g stroke="#ffb01f" stroke-width="${r * .24}" stroke-linecap="round">${Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return `<path d="M${x + Math.cos(a) * r * 1.45} ${y + Math.sin(a) * r * 1.45}L${x + Math.cos(a) * r * 1.85} ${y + Math.sin(a) * r * 1.85}"/>`; }).join('')}</g><circle cx="${x}" cy="${y}" r="${r}" fill="url(#gs)"/>`;
const moon = (x, y, r) => `<path transform="translate(${x} ${y}) scale(${r / 10})" d="M2-10A10 10 0 1 0 10 3 8.5 8.5 0 0 1 2-10z" fill="url(#gs)"/>`;
const cloud = (dy = 0) => `<path transform="translate(0 ${dy})" d="M17 50a11 11 0 0 1 .5-22A16 16 0 0 1 48 25a12.5 12.5 0 0 1 1 25z" fill="url(#gc)" stroke="#d8d4d0" stroke-width="2.4"/>`;
const drops = c => [22, 33, 44].map(x => `<path d="M${x} 50l-3 8" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`).join('');
export function icon(kind, day = true) {
  const orb = day ? sun : moon;
  const art = {
    clear: orb(32, 32, day ? 13 : 19), partly: orb(44, 20, day ? 9 : 13) + cloud(4), cloud: cloud(-4),
    rain: cloud(-8) + drops('#ff9a1f'), snow: cloud(-8) + drops('#f3efe9'),
    storm: cloud(-8) + '<path d="M35 38l-9 13h7l-3 11 11-15h-7l4-9z" fill="#ffb01f"/>',
    fog: cloud(-10) + '<path d="M14 49h36M20 56h26" stroke="#b9b2aa" stroke-width="3" stroke-linecap="round"/>',
  }[kind] || cloud(-4);
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="gs" x2="0" y2="1"><stop stop-color="#ffd35c"/><stop offset="1" stop-color="#ff930f"/></linearGradient><linearGradient id="gc" x2="0" y2="1"><stop stop-color="#77716c"/><stop offset="1" stop-color="#26221f"/></linearGradient></defs>${art}</svg>`;
}
export const envelope = '<svg viewBox="0 0 26 20" fill="none" stroke="#d8d4d0" stroke-width="2.2" aria-hidden="true"><path d="M1.5 1.5h23v17h-23zM2 2l11 9.500L24 2M2 18l8-8M24 18l-8-8"/></svg>';
export const tick = '<svg viewBox="0 0 20 20" fill="none" stroke="#ff8c0f" stroke-width="3" aria-hidden="true"><path d="M4 9l5 5L19 2"/></svg>';
