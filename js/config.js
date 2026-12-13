/**
 * js/config.js
 * Cấu hình dựng lại cho models.js & vfx.js (Game.Config).
 * shortcut: giá trị màu dựng lại từ những gì models.js/vfx.js đọc, bản gốc đã mất — chỉnh lại nếu tìm được config cũ.
 */
(function (global) {
  'use strict';
  const Game = (global.XianxiaGame = global.XianxiaGame || {});

  const ELEMENTS = {
    fire: { id: 'fire', name: 'Viêm Hoàng Kiếm Tôn', colorInt: 0xff5a1f, secondaryInt: 0xffc24a, robePrimary: 0x7a1408, robeSecondary: 0x2a0603 },
    lightning: { id: 'lightning', name: 'Cửu Tiêu Thần Lôi', colorInt: 0xa66eff, secondaryInt: 0x6fd2ff, robePrimary: 0x240b4a, robeSecondary: 0x080312 },
    wood: { id: 'wood', name: 'Thanh Mộc Linh Tiên', colorInt: 0x34d97b, secondaryInt: 0xc9ff7a, robePrimary: 0x186640, robeSecondary: 0x0b301e },
    water: { id: 'water', name: 'Thương Hải Song Kiếm', colorInt: 0x1d9bff, secondaryInt: 0x8ef3ff, robePrimary: 0x1076cc, robeSecondary: 0x083b7a },
    ice: { id: 'ice', name: 'Hàn Sương Trọng Kiếm', colorInt: 0x99e8ff, secondaryInt: 0xffffff, robePrimary: 0x3e82ad, robeSecondary: 0x183c57 },
  };

  // Mỗi hệ DPS dùng vũ khí riêng (models.js đọc config.weaponType)
  const DPS_CHARACTERS = {
    fire: { element: 'fire', role: 'dps', weaponType: 'sword' },
    lightning: { element: 'lightning', role: 'dps', weaponType: 'thunder_arms' },
    wood: { element: 'wood', role: 'dps', weaponType: 'wood_staff' },
    water: { element: 'water', role: 'dps', weaponType: 'water_swords' },
    ice: { element: 'ice', role: 'dps', weaponType: 'greatsword' },
  };

  Game.Config = {
    ELEMENTS,
    DPS_CHARACTERS,
    DPS_ORDER: ['fire', 'lightning', 'wood', 'water', 'ice'],
    CONSTANTS: {
      ARENA_RADIUS: 16,
      BUFF_CIRCLE_RADIUS: 3.6,
      MOVE_SPEED: 6.2,
      DASH_SPEED: 17,
      DASH_TIME: 0.22,
      ATTACK_COOLDOWN: 0.36,
      ATTACK_ANIM: 0.42,
    },
    DEFAULT_SKY: {
      top: 0x0b1530,
      horizon: 0x4a6a96,
      fog: 0x2a3d5c,
      ambient: 0xbfd4ff,
      dirLight: 0xfff1dc,
    },
  };
})(window);
