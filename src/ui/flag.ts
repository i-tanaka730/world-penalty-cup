import type { Nation } from '../data/roster';
/** simple national-colour emblem (generic colour fields, not official artwork) */
export function flag(n: Nation): string {
  const [d, ...c] = n.flag, W = 36, H = 24; let s = '';
  if (d === 'h' || d === 'v') c.forEach((x, i) => { const k = 1 / c.length; s += d === 'h' ? `<rect y="${i * k * H}" width="${W}" height="${k * H + 0.3}" fill="${x}"/>` : `<rect x="${i * k * W}" width="${k * W + 0.3}" height="${H}" fill="${x}"/>`; });
  else if (d === 'disc') s = `<rect width="${W}" height="${H}" fill="${c[0]}"/><circle cx="18" cy="12" r="7" fill="${c[1]}"/>${c[2] ? `<circle cx="18" cy="12" r="4" fill="${c[2]}"/>` : ''}`;
  else if (d === 'cross') s = `<rect width="${W}" height="${H}" fill="${c[0]}"/><rect x="${n.id === 'eng' ? 15.5 : 11}" width="5" height="${H}" fill="${c[1]}"/><rect y="9.500" width="${W}" height="5" fill="${c[1]}"/>`;
  return `<svg class="flag" viewBox="0 0 ${W} ${H}" role="img" aria-label="${n.name}">${s}</svg>`;
}
