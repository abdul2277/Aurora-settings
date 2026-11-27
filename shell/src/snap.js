'use strict';
// Snap zones for a display work area {x,y,width,height}. Geometry only.
const EDGE = 16;
const ZONES = [
  'left', 'right', 'top', 'bottom', 'maximize', 'center',
  'top-left', 'top-right', 'bottom-left', 'bottom-right',
  'left-third', 'center-third', 'right-third', 'left-two-thirds', 'right-two-thirds'
];
const isZone = (z) => ZONES.includes(z);

function detectZone(pt, area, edge = EDGE) {
  const l = pt.x <= area.x + edge, r = pt.x >= area.x + area.width - edge;
  const t = pt.y <= area.y + edge, b = pt.y >= area.y + area.height - edge;
  if (t && l) return 'top-left'; if (t && r) return 'top-right';
  if (b && l) return 'bottom-left'; if (b && r) return 'bottom-right';
  if (t) return 'maximize'; if (l) return 'left'; if (r) return 'right';
  return null;
}
function zoneRect(zone, a) {
  const hw = Math.floor(a.width / 2), hh = Math.floor(a.height / 2);
  const t1 = Math.floor(a.width / 3), t2 = Math.floor((2 * a.width) / 3);
  const R = (x, y, w, h) => ({ x: a.x + x, y: a.y + y, width: w, height: h });
  switch (zone) {
    case 'left': return R(0, 0, hw, a.height);
    case 'right': return R(hw, 0, a.width - hw, a.height);
    case 'top': return R(0, 0, a.width, hh);
    case 'bottom': return R(0, hh, a.width, a.height - hh);
    case 'maximize': return R(0, 0, a.width, a.height);
    case 'center': {
      const w = Math.floor(a.width * 0.6), h = Math.floor(a.height * 0.7);
      return R(Math.floor((a.width - w) / 2), Math.floor((a.height - h) / 2), w, h);
    }
    case 'top-left': return R(0, 0, hw, hh);
    case 'top-right': return R(hw, 0, a.width - hw, hh);
    case 'bottom-left': return R(0, hh, hw, a.height - hh);
    case 'bottom-right': return R(hw, hh, a.width - hw, a.height - hh);
    case 'left-third': return R(0, 0, t1, a.height);
    case 'center-third': return R(t1, 0, t2 - t1, a.height);
    case 'right-third': return R(t2, 0, a.width - t2, a.height);
    case 'left-two-thirds': return R(0, 0, t2, a.height);
    case 'right-two-thirds': return R(t1, 0, a.width - t1, a.height);
    default: return null;
  }
}
module.exports = { ZONES, isZone, detectZone, zoneRect };
