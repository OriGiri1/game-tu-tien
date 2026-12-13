/**
 * js/selftest.js — chạy bằng ?selftest
 * Dựng cả 5 hệ DPS, đánh 3 combo + E/Q mỗi hệ, tua mô phỏng; kiểm tra không lỗi, không NaN, hiệu ứng được dọn sạch.
 */
export function runSelfTest(g) {
  const results = [];
  const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
  for (const id of ['fire', 'lightning', 'wood', 'water', 'ice']) {
    try {
      g.setElement(id);
      for (let i = 0; i < 3; i++) { g.player.atkCd = 0; g.basicAttack(); g.advance(0.4); }
      g.castSkill('e'); g.advance(0.5);
      g.castSkill('q'); g.advance(0.5);
      let bad = null;
      g.scene.traverse((o) => {
        const p = o.position;
        if (!bad && !(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))) bad = o.name || o.type;
      });
      assert(!bad, `NaN position on ${bad}`);
      g.advance(12, 1 / 30);
      assert(g.vfx.effects.length === 0, `${g.vfx.effects.length} effects left after 12s`);
      results.push(`${id}: OK`);
    } catch (err) {
      results.push(`${id}: FAIL ${err.message}`);
      console.error(err);
    }
  }
  const ok = results.every((r) => r.endsWith('OK'));
  console.log(`[selftest] ${ok ? 'PASS' : 'FAIL'}\n` + results.join('\n'));
  window.__selftest = { ok, results };
  g.setElement('fire');
  return ok;
}
