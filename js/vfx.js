/**
 * js/vfx.js
 * Hệ thống Hiệu Ứng 3D Sắc Nét (High-Craft Procedural VFX):
 * - Chân Long 3D điêu khắc chi tiết (đầu rồng có hàm dưới há gầm, răng nanh, mắt sáng, sừng nhánh,
 *   râu rồng, bờm vây, thân 22 đốt có vây lưng, 4 móng vuốt & đuôi quạt) bay lượn uốn éo theo đường
 *   cong 3D thực (world-space path-following spine)!
 * - Vệt chém bán nguyệt vát nhọn 2 lớp, Kiếm Khí Lửa, Lốc Sét, Sóng Thần, Thiên Thạch cháy khí quyển,
 *   Cột Băng tinh thể đa trụ, Cổ Thụ Linh Khí tỏa mưa lá kiếm xanh ngọc, Pháp Trận & Cột Ánh Sáng.
 */
(function (global) {
  'use strict';

  const Game = (global.XianxiaGame = global.XianxiaGame || {});

  /**
   * Tạo geometry vệt chém bán nguyệt vát nhọn 2 đầu (mũi hướng +Z trong mặt phẳng XZ)
   */
  function createTaperedCrescentGeometry(innerR, outerR, arcAngle, steps) {
    const n = steps || 20;
    const half = arcAngle * 0.5;
    const shape = new THREE.Shape();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = -half + t * arcAngle;
      const thickness = Math.sin(t * Math.PI);
      const r = innerR + (outerR - innerR) * (0.25 + 0.75 * thickness);
      const x = Math.sin(a) * r;
      const y = Math.cos(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    for (let i = n; i >= 0; i--) {
      const t = i / n;
      const a = -half + t * arcAngle;
      const thickness = Math.sin(t * Math.PI);
      const r = innerR + (outerR - innerR) * (0.25 * (1 - thickness));
      const x = Math.sin(a) * r;
      const y = Math.cos(a) * r;
      shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape, 1);
    geo.rotateX(Math.PI / 2);
    geo.userData._shared = true;
    return geo;
  }

  /**
   * Tạo geometry lá kiếm xanh ngọc dùng chung (mũi hướng +Z, chuôi hướng -Z, nằm trong mặt phẳng XZ)
   */
  function createLeafBladeGeometry() {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.78);
    shape.quadraticCurveTo(0.24, 0.18, 0, -0.60);
    shape.quadraticCurveTo(-0.24, 0.18, 0, 0.78);
    const geo = new THREE.ShapeGeometry(shape, 10);
    geo.rotateX(Math.PI / 2);
    geo.userData._shared = true;
    return geo;
  }

  function createLeafSpineGeometry() {
    const geo = new THREE.OctahedronGeometry(0.11, 0);
    geo.scale(0.38, 0.32, 5.6);
    geo.translate(0, 0, 0.06);
    geo.userData._shared = true;
    return geo;
  }

  /**
   * ============================================================================
   * CHÂN LONG PHƯƠNG ĐÔNG 3D (Sculpted Eastern Dragon with True 3D Path-Following Spine)
   * Có đầu rồng sắc nét (hàm há gầm, răng nanh, mắt phát sáng, sừng nhánh hươu, râu rồng, bờm vây),
   * thân uốn lượn 20 đốt bám theo đường bay thực tế, vây lưng chạy dọc sống, 4 chân móng vuốt & đuôi quạt.
   * ============================================================================
   */
  class EasternDragon {
    constructor(opts) {
      const primaryColor = opts.primaryColor || 0xff3b14;
      const bellyColor = opts.bellyColor || 0xffd15c;
      const eyeColor = opts.eyeColor || 0xfff8b0;
      const hornColor = opts.hornColor || 0xffe49e;
      this.rainbow = !!opts.rainbow;
      this.baseScale = opts.scale || 1.0;
      this.segmentCount = opts.segmentCount || 20;
      this.segSpacing = (opts.segSpacing || 0.44) * this.baseScale;
      const RAINBOW_7 = [0xff2a2a, 0xff8c1a, 0xffe629, 0x2be65c, 0x1aa8ff, 0x5252ff, 0xc23bff];
      const rainbowMats = this.rainbow
        ? RAINBOW_7.map((c) => new THREE.MeshStandardMaterial({
            color: c,
            emissive: c,
            emissiveIntensity: 0.95,
            roughness: 0.2,
            metalness: 0.3,
          }))
        : null;

      this.root = new THREE.Group();
      this._scale = 1.0;
      this._initialized = false;
      this._spinePoints = [];
      this._tmpLook = new THREE.Vector3();
      this._tmpDir = new THREE.Vector3();
      this._tmpSide = new THREE.Vector3();
      this._tmpUp = new THREE.Vector3(0, 1, 0);

      // Vật liệu rồng nổi khối có ánh sáng nội tại sắc nét (không bị bệt trắng)
      const scaleMat = new THREE.MeshStandardMaterial({
        color: primaryColor,
        emissive: primaryColor,
        emissiveIntensity: 0.72,
        roughness: 0.28,
        metalness: 0.35,
      });
      const darkRidgeMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(primaryColor).multiplyScalar(0.55),
        emissive: primaryColor,
        emissiveIntensity: 0.38,
        roughness: 0.32,
        metalness: 0.45,
      });
      const bellyMat = new THREE.MeshStandardMaterial({
        color: bellyColor,
        emissive: bellyColor,
        emissiveIntensity: 0.85,
        roughness: 0.25,
        metalness: 0.25,
      });
      const hornMat = new THREE.MeshStandardMaterial({
        color: hornColor,
        emissive: hornColor,
        emissiveIntensity: 0.45,
        roughness: 0.24,
        metalness: 0.65,
      });
      const eyeMat = new THREE.MeshBasicMaterial({ color: eyeColor });
      const fangMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const finMat = new THREE.MeshBasicMaterial({
        color: bellyColor,
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide,
      });

      const s = this.baseScale;

      // === 1. ĐẦU RỒNG ĐIÊU KHẮC SẮC NÉT (Mũi hướng +Z) ===
      this.headGroup = new THREE.Group();

      // Hộp sọ thuôn góc cạnh & gò má rồng
      const cranium = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42 * s, 0), scaleMat);
      cranium.scale.set(1.05, 0.82, 1.22);
      cranium.position.set(0, 0.08 * s, -0.08 * s);
      this.headGroup.add(cranium);

      // Mõm trên vát thuôn sắc sảo + sống mũi nổi + chóp mũi loe
      const upperSnout = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.30 * s, 0.96 * s, 6), scaleMat);
      upperSnout.rotation.x = Math.PI / 2;
      upperSnout.scale.set(1.05, 1.0, 0.68);
      upperSnout.position.set(0, 0.05 * s, 0.66 * s);
      this.headGroup.add(upperSnout);

      const noseBridge = new THREE.Mesh(new THREE.ConeGeometry(0.13 * s, 0.92 * s, 4), darkRidgeMat);
      noseBridge.rotation.x = Math.PI / 2;
      noseBridge.position.set(0, 0.19 * s, 0.62 * s);
      this.headGroup.add(noseBridge);

      const snoutTip = new THREE.Mesh(new THREE.DodecahedronGeometry(0.20 * s, 0), scaleMat);
      snoutTip.scale.set(1.15, 0.72, 0.85);
      snoutTip.position.set(0, 0.06 * s, 1.14 * s);
      this.headGroup.add(snoutTip);

      // Nanh hàm trên sắc nhọn
      [-1, 1].forEach((side) => {
        const fang1 = new THREE.Mesh(new THREE.ConeGeometry(0.052 * s, 0.28 * s, 5), fangMat);
        fang1.rotation.x = Math.PI;
        fang1.position.set(side * 0.17 * s, -0.18 * s, 1.04 * s);
        const fang2 = new THREE.Mesh(new THREE.ConeGeometry(0.042 * s, 0.20 * s, 5), fangMat);
        fang2.rotation.x = Math.PI;
        fang2.position.set(side * 0.19 * s, -0.15 * s, 0.72 * s);
        this.headGroup.add(fang1, fang2);
      });

      // Hàm dưới có khớp mở ra gầm thét + lõi linh lực phát sáng trong họng!
      this.jawPivot = new THREE.Group();
      this.jawPivot.position.set(0, -0.12 * s, 0.06 * s);
      const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(0.40 * s, 0.18 * s, 0.96 * s), bellyMat);
      lowerJaw.position.set(0, -0.06 * s, 0.50 * s);
      this.jawPivot.add(lowerJaw);
      [-1, 1].forEach((side) => {
        const lFang = new THREE.Mesh(new THREE.ConeGeometry(0.044 * s, 0.22 * s, 5), fangMat);
        lFang.position.set(side * 0.14 * s, 0.10 * s, 0.88 * s);
        this.jawPivot.add(lFang);
      });
      this.headGroup.add(this.jawPivot);

      const mouthCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.22 * s, 10, 8),
        new THREE.MeshBasicMaterial({ color: eyeColor })
      );
      mouthCore.position.set(0, -0.06 * s, 0.42 * s);
      this.headGroup.add(mouthCore);

      // Cung mày dữ tợn & Đôi mắt rồng phát sáng rực rỡ dễ nhìn từ xa
      [-1, 1].forEach((side) => {
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24 * s, 0.10 * s, 0.44 * s), darkRidgeMat);
        brow.position.set(side * 0.30 * s, 0.28 * s, 0.22 * s);
        brow.rotation.z = -side * 0.32;
        brow.rotation.y = side * 0.18;

        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11 * s, 10, 8), eyeMat);
        eye.scale.set(0.65, 0.85, 1.35);
        eye.position.set(side * 0.34 * s, 0.16 * s, 0.24 * s);
        this.headGroup.add(brow, eye);
      });

      // Cặp sừng rồng phân nhánh kiểu Chân Long Phương Đông (CatmullRomCurve3 + TubeGeometry)
      [-1, 1].forEach((side) => {
        const mainHornCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.22 * s, 0.28 * s, -0.18 * s),
          new THREE.Vector3(side * 0.42 * s, 0.68 * s, -0.68 * s),
          new THREE.Vector3(side * 0.56 * s, 0.96 * s, -1.32 * s),
          new THREE.Vector3(side * 0.48 * s, 1.24 * s, -1.78 * s),
        ]);
        const mainHorn = new THREE.Mesh(
          new THREE.TubeGeometry(mainHornCurve, 12, 0.068 * s, 6, false),
          hornMat
        );
        const branchCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.42 * s, 0.68 * s, -0.68 * s),
          new THREE.Vector3(side * 0.72 * s, 1.02 * s, -0.94 * s),
          new THREE.Vector3(side * 0.86 * s, 1.28 * s, -1.10 * s),
        ]);
        const branchHorn = new THREE.Mesh(
          new THREE.TubeGeometry(branchCurve, 8, 0.042 * s, 5, false),
          hornMat
        );
        this.headGroup.add(mainHorn, branchHorn);
      });

      // Hai sợi râu rồng thanh mảnh uốn lượn dài phía trước mõm
      this.whiskers = [];
      [-1, 1].forEach((side) => {
        const wCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.20 * s, 0.02 * s, 1.04 * s),
          new THREE.Vector3(side * 0.56 * s, -0.05 * s, 0.58 * s),
          new THREE.Vector3(side * 0.82 * s, 0.14 * s, -0.15 * s),
          new THREE.Vector3(side * 0.96 * s, -0.08 * s, -0.88 * s),
        ]);
        const whisker = new THREE.Mesh(
          new THREE.TubeGeometry(wCurve, 12, 0.017 * s, 5, false),
          hornMat
        );
        this.headGroup.add(whisker);
        this.whiskers.push(whisker);
      });

      // Bờm rồng & vây má xòe rộng sau đầu tạo thần thái uy mãnh
      for (let m = 0; m < 7; m++) {
        const a = ((m / 6) - 0.5) * Math.PI * 1.35;
        const maneBlade = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.72 * s, 4), finMat);
        maneBlade.position.set(Math.sin(a) * 0.44 * s, Math.cos(a) * 0.36 * s + 0.06 * s, -0.46 * s);
        maneBlade.rotation.x = -Math.PI * 0.42;
        maneBlade.rotation.z = -a * 0.85;
        this.headGroup.add(maneBlade);
      }

      this.root.add(this.headGroup);

      // === 2. THÂN RỒNG UỐN LƯỢN (20 đốt bám theo đường cong thực, có vây lưng, bụng sáng & 4 móng vuốt) ===
      this.segments = [];
      for (let i = 0; i < this.segmentCount; i++) {
        const t = i / (this.segmentCount - 1);
        // Cổ thon -> ngực nở -> thân dài mềm mại -> đuôi vuốt nhọn
        const profile = t < 0.14
          ? 0.76 + (t / 0.14) * 0.24
          : Math.pow(1 - (t - 0.14) / 0.86, 0.62) * 0.92 + 0.14;
        const r = 0.40 * s * profile;

        const segGroup = new THREE.Group();

        // Đốt vảy lưng bọc tròn thuôn dọc theo trục Z (hỗ trợ 7 sắc cầu vồng)
        const segScaleMat = rainbowMats ? rainbowMats[i % 7] : (i % 2 === 0 ? scaleMat : darkRidgeMat);
        const segFinMat = rainbowMats ? rainbowMats[(i + 2) % 7] : finMat;
        const bodyShell = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), segScaleMat);
        bodyShell.scale.set(0.92, 0.82, 1.65);
        segGroup.add(bodyShell);

        // Bụng rồng phát sáng tương phản
        const bellyPlate = new THREE.Mesh(new THREE.SphereGeometry(r * 0.78, 8, 6), bellyMat);
        bellyPlate.scale.set(0.86, 0.52, 1.55);
        bellyPlate.position.y = -r * 0.34;
        segGroup.add(bellyPlate);

        // Vây lưng rồng sắc nhọn chạy dọc sống lưng
        const dorsalFin = new THREE.Mesh(new THREE.ConeGeometry(r * 0.26, r * 1.45, 4), segFinMat);
        dorsalFin.position.set(0, r * 0.92, -r * 0.22);
        dorsalFin.rotation.x = -0.52;
        segGroup.add(dorsalFin);

        // 4 Chân Rồng có 3 móng vuốt sắc (tại đốt 4 và đốt 12)
        if (i === 4 || i === 12) {
          [-1, 1].forEach((side) => {
            const leg = new THREE.Group();
            leg.position.set(side * r * 0.85, -r * 0.25, 0);
            const upperLeg = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.26, r * 0.20, r * 1.15, 6), scaleMat);
            upperLeg.rotation.z = side * 0.75;
            upperLeg.rotation.x = -0.45;
            upperLeg.position.set(side * r * 0.42, -r * 0.35, -r * 0.20);
            leg.add(upperLeg);
            // 3 móng vuốt vàng sáng
            for (let c = -1; c <= 1; c++) {
              const claw = new THREE.Mesh(new THREE.ConeGeometry(r * 0.08, r * 0.48, 4), hornMat);
              claw.position.set(side * r * 0.85 + c * r * 0.14, -r * 0.78, -r * 0.35 + c * r * 0.08);
              claw.rotation.x = Math.PI * 0.78;
              claw.rotation.z = side * 0.35;
              leg.add(claw);
            }
            segGroup.add(leg);
          });
        }

        // Đuôi lửa / vây đuôi thon gọn liền mạch ở đốt cuối
        if (i === this.segmentCount - 1) {
          for (let f = -1; f <= 1; f++) {
            const len = (f === 0 ? 0.92 : 0.66) * s;
            const tailBlade = new THREE.Mesh(new THREE.ConeGeometry(0.075 * s, len, 4), f === 0 ? scaleMat : finMat);
            tailBlade.rotation.x = -Math.PI * 0.5;
            tailBlade.rotation.z = f * 0.24;
            tailBlade.position.set(f * 0.06 * s, 0, -len * 0.52);
            segGroup.add(tailBlade);
          }
        }

        this.root.add(segGroup);
        this.segments.push(segGroup);
      }

      // Khởi tạo mảng điểm lịch sử quỹ đạo cho thân uốn lượn
      for (let i = 0; i <= this.segmentCount; i++) {
        this._spinePoints.push(new THREE.Vector3());
      }
    }

    /**
     * Đặt lại chuỗi đốt thân theo hướng khởi đầu mượt mà (tránh giật frame đầu tiên)
     */
    initAt(headPos, forwardDir) {
      const dir = forwardDir && forwardDir.lengthSq() > 0.0001
        ? forwardDir.clone().normalize()
        : new THREE.Vector3(0, 0, 1);
      const spacing = this.segSpacing * this._scale;
      for (let i = 0; i < this._spinePoints.length; i++) {
        this._spinePoints[i].copy(headPos).addScaledVector(dir, -i * spacing);
      }
      this._initialized = true;
    }

    /**
     * Cập nhật vị trí đầu & kéo toàn bộ 20 đốt thân uốn lượn tự nhiên theo đúng đường bay 3D!
     */
    updatePose(headPos, lookTarget, scaleMultiplier, time, jawOpen) {
      this._scale = scaleMultiplier || 1.0;
      const spacing = this.segSpacing * this._scale;

      if (!this._initialized) {
        const initFwd = this._tmpDir.subVectors(lookTarget, headPos);
        this.initAt(headPos, initFwd);
      }

      // 1. Cập nhật đầu rồng
      this._spinePoints[0].copy(headPos);
      this.headGroup.position.copy(headPos);
      this.headGroup.scale.setScalar(this._scale);
      this.headGroup.lookAt(lookTarget);

      // Hàm dưới mở gầm + râu rồng rung nhẹ
      this.jawPivot.rotation.x = (jawOpen !== undefined ? jawOpen : 0.36) + Math.sin(time * 11) * 0.06;
      if (this.whiskers.length === 2) {
        this.whiskers[0].rotation.z = Math.sin(time * 9) * 0.10;
        this.whiskers[1].rotation.z = -Math.sin(time * 9) * 0.10;
      }

      // 2. Kéo chuỗi đốt thân theo thuật toán FABRIK / Follow-the-Leader + sóng uốn thân rồng sin()
      for (let i = 1; i < this._spinePoints.length; i++) {
        const prev = this._spinePoints[i - 1];
        const curr = this._spinePoints[i];
        this._tmpDir.subVectors(curr, prev);
        const d = this._tmpDir.length();
        if (d > 0.0001) {
          this._tmpDir.multiplyScalar(spacing / d);
          curr.copy(prev).add(this._tmpDir);
        } else {
          curr.copy(prev).add(new THREE.Vector3(0, 0, -spacing));
        }

        // Đặt đốt thân kèm độ uốn sóng ngang S-curve mượt mà
        const seg = this.segments[i - 1];
        this._tmpSide.crossVectors(this._tmpDir, this._tmpUp);
        if (this._tmpSide.lengthSq() < 0.001) {
          this._tmpSide.set(1, 0, 0);
        } else {
          this._tmpSide.normalize();
        }
        const waveAmp = 0.16 * this.baseScale * this._scale * Math.min(1, i / 4);
        const waveOffset = Math.sin(time * 10.5 - i * 0.55) * waveAmp;
        seg.position.copy(curr).addScaledVector(this._tmpSide, waveOffset);
        seg.scale.setScalar(this._scale);
        seg.lookAt(prev);
      }
    }

    setVisible(vis) {
      this.root.visible = !!vis;
    }
  }

  /**
   * Tạo đường sét gãy khúc (Lightning Bolt Line) giữa 2 điểm trong không gian 3D
   */
  function easeOutBackLocal(t) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function createLightningBoltLine(startPos, endPos, colorInt, jitter, steps) {
    const pts = [];
    const n = steps || 8;
    const j = jitter || 0.7;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = new THREE.Vector3().lerpVectors(startPos, endPos, t);
      if (i > 0 && i < n) {
        p.x += (Math.random() - 0.5) * j;
        p.y += (Math.random() - 0.5) * j * 0.6;
        p.z += (Math.random() - 0.5) * j;
      }
      pts.push(p);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: colorInt,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
    });
    return new THREE.Line(geo, mat);
  }

  /**
   * Tạo tia sét 3D khối ống sắc nét (lõi trắng sáng + hào quang điện xanh tím + nhánh phụ rẽ tia)
   */
  function createThickLightningBolt(startPos, endPos, glowColor, radius, jitter, steps, withBranch) {
    const group = new THREE.Group();
    const pts = [];
    const n = steps || 9;
    const j = jitter || 1.1;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = new THREE.Vector3().lerpVectors(startPos, endPos, t);
      if (i > 0 && i < n) {
        const env = Math.sin(t * Math.PI);
        p.x += (Math.random() - 0.5) * j * (0.45 + env);
        p.y += (Math.random() - 0.5) * j * 0.45;
        p.z += (Math.random() - 0.5) * j * (0.45 + env);
      }
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const coreRad = radius || 0.085;
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glowMat = new THREE.MeshBasicMaterial({
      color: glowColor || 0x8ef2ff,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, n * 2, coreRad, 5, false), coreMat));
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, n * 2, coreRad * 2.45, 6, false), glowMat));

    if (withBranch && pts.length > 4) {
      const bIdx = 2 + Math.floor(Math.random() * (pts.length - 4));
      const bStart = pts[bIdx].clone();
      const bEnd = bStart.clone().add(new THREE.Vector3(
        (Math.random() - 0.5) * 4.5,
        -1.5 - Math.random() * 2.5,
        (Math.random() - 0.5) * 4.5
      ));
      const bMid = bStart.clone().lerp(bEnd, 0.5).add(new THREE.Vector3(
        (Math.random() - 0.5) * 1.2,
        (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 1.2
      ));
      const bCurve = new THREE.CatmullRomCurve3([bStart, bMid, bEnd]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(bCurve, 8, coreRad * 0.6, 4, false), coreMat));
      group.add(new THREE.Mesh(new THREE.TubeGeometry(bCurve, 8, coreRad * 1.5, 5, false), glowMat));
    }
    return group;
  }

  /**
   * Tạo hình khối bức tường sóng thần uốn cong (C-shaped curling barrel wave) chạy dọc theo cung tròn
   * hướng mặt sóng cuộn đổ về tâm (0, 0, 0)
   */
  function createCurlingWaveGeometry(arcRadius, arcSpan, waveHeight, curlDepth, arcSegs, profileSegs) {
    const aSegs = arcSegs || 16;
    const pSegs = profileSegs || 10;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    // Profile (u = 0 đáy chân sóng -> u = 1 đỉnh mào sóng cuộn đổ vào trong tâm)
    for (let i = 0; i <= aSegs; i++) {
      const u = i / aSegs;
      const theta = (u - 0.5) * arcSpan;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      // Độ cao gợn nhẹ ở 2 mép để nối mượt thành bức tường sóng liên hoàn
      const crestMod = 0.84 + 0.16 * Math.sin(u * Math.PI);

      for (let j = 0; j <= pSegs; j++) {
        const v = j / pSegs;
        let dr = 0;
        let y = 0;
        if (v < 0.72) {
          // Thân sóng dốc dựng đứng rồi bắt đầu uốn cong vào tâm
          const k = v / 0.72;
          y = Math.sin(k * Math.PI * 0.5) * waveHeight * crestMod;
          dr = -Math.pow(k, 1.8) * curlDepth * 0.52;
        } else {
          // Đỉnh mào sóng cuộn tròn đổ ập về phía tâm
          const k = (v - 0.72) / 0.28;
          const curlAng = k * Math.PI * 0.85;
          y = waveHeight * crestMod - (1 - Math.cos(curlAng)) * waveHeight * 0.18;
          dr = -curlDepth * (0.52 + Math.sin(curlAng) * 0.58);
        }
        const r = Math.max(0.5, arcRadius + dr);
        positions.push(cosT * r, y, sinT * r);
        normals.push(-cosT, 0.35, -sinT);
        uvs.push(u, v);
      }
    }

    const row = pSegs + 1;
    for (let i = 0; i < aSegs; i++) {
      for (let j = 0; j < pSegs; j++) {
        const a = i * row + j;
        const b = (i + 1) * row + j;
        const c = (i + 1) * row + (j + 1);
        const d = i * row + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Tạo texture Vòng Tròn Thái Cực Âm Dương + Bát Quái Trung Hoa sắc nét (512x512) cho Chiêu Nộ Hệ Băng
   */
  function createYinYangTexture() {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const cx = size / 2;
    const cy = size / 2;

    ctx.clearRect(0, 0, size, size);

    // Hào quang ngoài cùng
    const outerGlow = ctx.createRadialGradient(cx, cy, 120, cx, cy, 250);
    outerGlow.addColorStop(0, 'rgba(130, 235, 255, 0.38)');
    outerGlow.addColorStop(0.75, 'rgba(70, 195, 255, 0.22)');
    outerGlow.addColorStop(1, 'rgba(20, 120, 220, 0)');
    ctx.fillStyle = outerGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, 250, 0, Math.PI * 2);
    ctx.fill();

    // Vòng viền Bát Quái ngoài
    ctx.strokeStyle = 'rgba(215, 250, 255, 0.92)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 238, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(120, 225, 255, 0.78)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 182, 0, Math.PI * 2);
    ctx.stroke();

    // Vẽ 8 quẻ Bát Quái (Bagua Trigrams) xung quanh vòng tròn
    const trigrams = [
      [1, 1, 1], [0, 1, 1], [1, 0, 1], [0, 0, 1],
      [1, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 0],
    ];
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI * 2) / 8;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.fillStyle = '#dffaff';
      for (let bar = 0; bar < 3; bar++) {
        const y = -194 - bar * 13;
        if (trigrams[i][bar] === 1) {
          ctx.fillRect(-26, y, 52, 7);
        } else {
          ctx.fillRect(-26, y, 21, 7);
          ctx.fillRect(5, y, 21, 7);
        }
      }
      ctx.restore();
    }

    // Hình Thái Cực Âm Dương chuẩn cổ điển (bán kính R = 162)
    const R = 162;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();

    // Nền Âm (Xanh đen băng sâu)
    ctx.fillStyle = '#071c36';
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

    // Nửa Dương (Trắng tuyết phát sáng)
    ctx.fillStyle = '#f2fcff';
    ctx.beginPath();
    ctx.arc(cx, cy, R, -Math.PI / 2, Math.PI / 2, false);
    ctx.arc(cx, cy + R / 2, R / 2, Math.PI / 2, -Math.PI / 2, true);
    ctx.arc(cx, cy - R / 2, R / 2, Math.PI / 2, -Math.PI / 2, false);
    ctx.closePath();
    ctx.fill();

    // Mắt Âm trong phần Dương
    ctx.fillStyle = '#071c36';
    ctx.beginPath();
    ctx.arc(cx, cy - R / 2, R * 0.145, 0, Math.PI * 2);
    ctx.fill();

    // Mắt Dương trong phần Âm
    ctx.fillStyle = '#f2fcff';
    ctx.beginPath();
    ctx.arc(cx, cy + R / 2, R * 0.145, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Viền phát sáng bọc hình Thái Cực
    ctx.strokeStyle = '#9cf0ff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  class VFXManager {
    constructor(scene, floatingLayerEl) {
      this.scene = scene;
      this.floatingLayer = floatingLayerEl;
      this.effects = [];
      this.floatingTexts = [];
      this._projVec = new THREE.Vector3();
      this._tmpVec = new THREE.Vector3();
      this._tmpDir = new THREE.Vector3();
      this._glowTex = Game.Models.createSoftGlowTexture();
      this._circleTex = Game.Models.createMagicCircleTexture();
      this._yinYangTex = createYinYangTexture();
      this._leafBladeGeo = createLeafBladeGeometry();
      this._leafSpineGeo = createLeafSpineGeometry();
      this._slashOuterGeo = createTaperedCrescentGeometry(0.95, 2.15, Math.PI * 0.88, 22);
      this._slashCoreGeo = createTaperedCrescentGeometry(1.22, 1.88, Math.PI * 0.78, 18);
      this._waveOuterGeo = createTaperedCrescentGeometry(0.75, 1.65, Math.PI * 0.86, 20);
      this._waveCoreGeo = createTaperedCrescentGeometry(1.02, 1.48, Math.PI * 0.74, 16);
    }

    _add(effect) {
      this.effects.push(effect);
      return effect;
    }

    _disposeObject(obj) {
      if (!obj) return;
      if (obj.parent) obj.parent.remove(obj);
      const disposedGeos = new Set();
      const disposedMats = new Set();
      obj.traverse((child) => {
        if (child.geometry && !child.geometry.userData._shared && !disposedGeos.has(child.geometry)) {
          child.geometry.dispose();
          disposedGeos.add(child.geometry);
        }
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if (m && !m.userData._shared && !disposedMats.has(m)) {
              m.dispose();
              disposedMats.add(m);
            }
          });
        }
      });
    }

    /**
     * Hiển thị Floating Combat Text
     */
    spawnFloatingText(worldPos, text, kind, colorHex) {
      if (!this.floatingLayer) return;
      const el = document.createElement('div');
      el.className = 'float-dmg ' + (kind || 'normal');
      el.textContent = text;
      if (colorHex && kind !== 'heal' && kind !== 'shield') {
        el.style.color = colorHex;
      }
      this.floatingLayer.appendChild(el);

      const basePos = new THREE.Vector3(worldPos.x || 0, worldPos.y || 0, worldPos.z || 0);
      this.floatingTexts.push({
        el,
        worldPos: basePos.add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 0.9,
            1.7 + Math.random() * 0.5,
            (Math.random() - 0.5) * 0.9
          )
        ),
        age: 0,
        duration: kind === 'heavy' ? 1.15 : 0.9,
        riseSpeed: kind === 'heavy' ? 2.4 : 1.9,
      });
    }

    /**
     * Vụ nổ hạt bụi sáng
     */
    spawnParticleBurst(pos, colorInt, count, speed, size, life) {
      const n = count || 18;
      const spd = speed || 6.5;
      const maxLife = life || 0.55;
      const positions = new Float32Array(n * 3);
      const velocities = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        positions[i * 3] = pos.x;
        positions[i * 3 + 1] = pos.y;
        positions[i * 3 + 2] = pos.z;
        const a = Math.random() * Math.PI * 2;
        const elev = (Math.random() - 0.2) * Math.PI;
        const v = spd * (0.45 + Math.random() * 0.85);
        velocities[i * 3] = Math.cos(a) * Math.cos(elev) * v;
        velocities[i * 3 + 1] = Math.abs(Math.sin(elev)) * v + 1.2;
        velocities[i * 3 + 2] = Math.sin(a) * Math.cos(elev) * v;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        map: this._glowTex,
        color: colorInt,
        size: size || 0.55,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pts = new THREE.Points(geo, mat);
      this.scene.add(pts);

      return this._add({
        obj: pts,
        age: 0,
        duration: maxLife,
        update(dt) {
          const arr = geo.attributes.position.array;
          for (let i = 0; i < n; i++) {
            arr[i * 3] += velocities[i * 3] * dt;
            arr[i * 3 + 1] += velocities[i * 3 + 1] * dt;
            arr[i * 3 + 2] += velocities[i * 3 + 2] * dt;
            velocities[i * 3 + 1] -= 9.5 * dt;
          }
          geo.attributes.position.needsUpdate = true;
          mat.opacity = Math.max(0, 1 - this.age / this.duration);
        },
      });
    }

    /**
     * Sóng xung kích lan rộng trên mặt đất
     */
    spawnShockwave(pos, colorInt, maxRadius, duration) {
      const geo = new THREE.RingGeometry(0.45, 0.92, 32);
      const mat = new THREE.MeshBasicMaterial({
        color: colorInt,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(geo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pos.x, 0.08, pos.z);
      this.scene.add(ring);

      return this._add({
        obj: ring,
        age: 0,
        duration: duration || 0.45,
        update() {
          const t = Math.min(1, this.age / this.duration);
          const s = 0.6 + t * (maxRadius || 5.0);
          ring.scale.setScalar(s);
          mat.opacity = (1 - t) * 0.85;
        },
      });
    }

    /**
     * Lóe sáng linh khí khi chuyển đổi nhân vật (Phím 1-4)
     */
    spawnSwitchBurst(pos, colorInt) {
      const group = new THREE.Group();
      group.position.set(pos.x, 0.05, pos.z);
      const colMat = new THREE.MeshBasicMaterial({
        color: colorInt,
        transparent: true,
        opacity: 0.34,
        side: THREE.FrontSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.05, 3.4, 16, 1, true), colMat);
      col.position.y = 1.7;
      group.add(col);
      this.scene.add(group);

      this.spawnShockwave(pos, colorInt, 3.2, 0.38);
      this.spawnParticleBurst(new THREE.Vector3(pos.x, 1.1, pos.z), colorInt, 20, 5.5, 0.48, 0.45);

      return this._add({
        obj: group,
        age: 0,
        duration: 0.42,
        update() {
          const t = this.age / this.duration;
          col.scale.set(1 + t * 0.7, 1 + t * 0.5, 1 + t * 0.7);
          colMat.opacity = (1 - t) * 0.34;
        },
      });
    }

    /**
     * Vệt linh khí khi Lướt/Né (Dash)
     */
    spawnDashTrail(pos, yaw, colorInt) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: colorInt,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.05, 6, 18), ringMat);
      ring.position.set(pos.x, 1.05, pos.z);
      ring.rotation.y = yaw;
      this.scene.add(ring);

      return this._add({
        obj: ring,
        age: 0,
        duration: 0.3,
        update() {
          const t = this.age / this.duration;
          ring.scale.setScalar(1 + t * 1.1);
          ringMat.opacity = (1 - t) * 0.65;
        },
      });
    }

    /**
     * Vệt chém bán nguyệt vát nhọn 2 lớp sắc nét cho đòn đánh thường cận chiến
     */
    spawnSlashArc(pos, yaw, colorInt, secondaryInt, scale, comboIdx) {
      const group = new THREE.Group();
      group.position.set(pos.x, 1.25, pos.z);
      group.rotation.y = yaw;

      const outerMat = new THREE.MeshBasicMaterial({
        color: colorInt,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const coreMat = new THREE.MeshBasicMaterial({
        color: secondaryInt || 0xfff4d2,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const s = scale || 1.0;
      const outerArc = new THREE.Mesh(this._slashOuterGeo, outerMat);
      outerArc.scale.setScalar(s);
      const coreArc = new THREE.Mesh(this._slashCoreGeo, coreMat);
      coreArc.scale.setScalar(s);
      coreArc.position.y = 0.02;

      const tilt = comboIdx % 4 === 0 ? 0.38 : comboIdx % 4 === 1 ? -0.38 : comboIdx % 4 === 2 ? 0.04 : 1.35;
      group.rotation.z = tilt;
      group.add(outerArc, coreArc);
      this.scene.add(group);

      return this._add({
        obj: group,
        age: 0,
        duration: 0.24,
        update(dt) {
          const t = this.age / this.duration;
          group.rotation.y += dt * (comboIdx % 2 === 0 ? 5.6 : -5.6);
          const grow = 1 + t * 0.32;
          outerArc.scale.setScalar(s * grow);
          coreArc.scale.setScalar(s * grow);
          outerMat.opacity = (1 - t) * 0.88;
          coreMat.opacity = (1 - t) * 0.95;
        },
      });
    }

    /**
     * Tia linh lực khóa mục tiêu (hỗ trợ scale 3x cho DPS)
     */
    spawnRangedBolt(startPos, targetGetter, colorInt, secondaryInt, speed, onHit, scale) {
      const s = scale || 1.0;
      const group = new THREE.Group();
      group.position.copy(startPos);
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22 * s, 1),
        new THREE.MeshBasicMaterial({ color: secondaryInt || 0xffffff })
      );
      core.scale.set(0.7, 0.7, 1.8);
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(0.36 * s, 10, 8),
        new THREE.MeshBasicMaterial({
          color: colorInt,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      group.add(core, aura);
      this.scene.add(group);

      const vfx = this;
      let hitDone = false;
      return this._add({
        obj: group,
        age: 0,
        duration: 2.6,
        update(dt) {
          if (hitDone) return;
          const target = targetGetter();
          const toTarget = vfx._tmpDir.subVectors(target, group.position);
          const dist = toTarget.length();
          const step = (speed || 30) * dt;
          group.lookAt(target);
          if (dist <= step + 0.6 || this.age >= this.duration) {
            hitDone = true;
            this.age = this.duration;
            vfx.spawnParticleBurst(target, colorInt, Math.round(12 * Math.min(2, s)), 5.0 * Math.min(1.8, s), 0.42 * Math.min(2, s), 0.38);
            if (onHit) onHit();
            return;
          }
          toTarget.divideScalar(dist);
          group.position.addScaledVector(toTarget, step);
          core.rotation.z += dt * 10;
        },
      });
    }

    /**
     * LÔI DPS E: Tia sét chấn nhiếp đánh trúng kẻ địch làm giảm tốc đánh
     */
    spawnLightningZapE(startPos, targetPos) {
      const root = new THREE.Group();
      const sPos = new THREE.Vector3(startPos.x, 1.4, startPos.z);
      const ePos = new THREE.Vector3(targetPos.x, 1.3, targetPos.z);
      for (let i = 0; i < 4; i++) {
        const bolt = createLightningBoltLine(sPos, ePos, i % 2 === 0 ? 0xa574ff : 0x8ef2ff, 1.3, 8);
        root.add(bolt);
      }
      this.scene.add(root);
      this.spawnShockwave(targetPos, 0x9d6dff, 6.5, 0.45);
      this.spawnParticleBurst(ePos, 0x8ef2ff, 28, 9.5, 0.65, 0.48);
      return this._add({ obj: root, age: 0, duration: 0.34 });
    }

    /**
     * HỎA DPS E: Luồng Kiếm Khí Lửa hình bán nguyệt khổng lồ (to gấp 3 lần) lao thẳng khóa mục tiêu
     */
    spawnFireCrescentWave(startPos, targetGetter, onHit, scale) {
      const s = scale || 3.0;
      const group = new THREE.Group();
      group.position.copy(startPos);

      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xff3b14,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const innerMat = new THREE.MeshBasicMaterial({
        color: 0xffe875,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const crescent = new THREE.Mesh(this._waveOuterGeo, outerMat);
      crescent.scale.setScalar(s);
      const coreArc = new THREE.Mesh(this._waveCoreGeo, innerMat);
      coreArc.scale.setScalar(s);
      coreArc.position.y = 0.04;
      group.add(crescent, coreArc);
      if (targetGetter) group.lookAt(targetGetter());
      this.scene.add(group);

      const vfx = this;
      let hitDone = false;
      let trailAccum = 0;
      return this._add({
        obj: group,
        age: 0,
        duration: 2.5,
        update(dt) {
          if (hitDone) return;
          const target = targetGetter();
          const dir = vfx._tmpDir.subVectors(target, group.position);
          const dist = dir.length();
          const step = 36 * dt;
          group.lookAt(target);
          trailAccum += dt;
          if (trailAccum >= 0.045) {
            trailAccum = 0;
            vfx.spawnParticleBurst(group.position, 0xff6b24, 5, 3.8, 0.55, 0.28);
          }
          if (dist <= step + 1.0 || this.age >= this.duration) {
            hitDone = true;
            this.age = this.duration;
            vfx.spawnParticleBurst(target, 0xff5a1f, 34, 11, 0.85, 0.55);
            vfx.spawnShockwave(target, 0xff6b24, 6.2, 0.42);
            if (onHit) onHit();
            return;
          }
          dir.divideScalar(dist);
          group.position.addScaledVector(dir, step);
        },
      });
    }

    /**
     * HỎA DPS Q — VIÊM NGỤC TAM LONG LÃNH ĐỊA:
     * Mặt đất sụp đổ thành biển nham thạch, kẻ địch bất động trên 1 tảng đá nổi duy nhất.
     * Người chơi bay từ từ lên không trung tỏa ánh vàng của lửa, triệu hồi 3 rồng lửa lượn vờn
     * quanh cơ thể rồi lần lượt tấn công kẻ địch nổ tung; kết thúc mặt đất trở lại bình thường!
     */
    spawnFireDragonsUltimate(casterGetter, targetGetter, callbacks) {
      const vfx = this;
      const root = new THREE.Group();
      this.scene.add(root);

      // Tảng đá nham thạch nổi duy nhất dưới chân kẻ địch giữa biển dung nham
      const initTarget = targetGetter();
      const rockGroup = new THREE.Group();
      rockGroup.position.set(initTarget.x, -0.35, initTarget.z);
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0x261712,
        emissive: 0x8c2408,
        emissiveIntensity: 0.45,
        roughness: 0.85,
        flatShading: true,
      });
      const rockTop = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 1.75, 1.4, 8), rockMat);
      rockTop.position.y = -0.35;
      const rockBottom = new THREE.Mesh(new THREE.ConeGeometry(1.72, 2.2, 7), rockMat);
      rockBottom.rotation.x = Math.PI;
      rockBottom.position.y = -2.1;
      const magmaRim = new THREE.Mesh(
        new THREE.TorusGeometry(2.35, 0.08, 6, 16),
        new THREE.MeshBasicMaterial({ color: 0xff9d2e })
      );
      magmaRim.rotation.x = Math.PI / 2;
      magmaRim.position.y = 0.25;
      rockGroup.add(rockTop, rockBottom, magmaRim);
      root.add(rockGroup);

      // 10 Chân Long Lửa đỏ-vàng rực rỡ lượn vờn quanh thân rồi tấn công liên hoàn!
      const dragonCount = 10;
      const dragons = [];
      for (let i = 0; i < dragonCount; i++) {
        const d = new EasternDragon({
          primaryColor: i % 2 === 0 ? 0xff3610 : 0xff5a14,
          bellyColor: 0xffdc5e,
          eyeColor: 0xfff9c4,
          hornColor: 0xffea96,
          scale: 0.64,
          segmentCount: 13,
          segSpacing: 0.40,
        });
        d.baseAngle = (i * Math.PI * 2) / dragonCount;
        d.tierOffset = (i % 3 - 1) * 1.15;
        d.diveStart = 1.85 + i * 0.22;
        d.diveEnd = d.diveStart + 0.46;
        d.impacted = false;
        d.coilEndPos = new THREE.Vector3();
        d.launchPos = new THREE.Vector3(0, 18, 0);
        d.launchReady = false;
        d.trailAccum = 0;
        root.add(d.root);
        dragons.push(d);
      }

      const headPos = new THREE.Vector3();
      const lookPos = new THREE.Vector3();
      const ctrlPos = new THREE.Vector3();
      const totalDur = 4.65;
      let goldSparkTimer = 0;

      return this._add({
        obj: root,
        age: 0,
        duration: totalDur,
        update(dt) {
          const t = this.age;
          const casterPos = casterGetter();
          const targetPos = targetGetter();
          rockGroup.position.set(targetPos.x, -0.32 + Math.sin(t * 2.4) * 0.06, targetPos.z);

          // Người chơi bay từ từ lên không trung (y=0 -> 5.0m) rồi hạ xuống cuối chiêu
          let liftY = 0;
          if (t < 1.35) {
            const p = t / 1.35;
            liftY = (1 - Math.pow(1 - p, 2)) * 5.0;
          } else if (t < totalDur - 0.6) {
            liftY = 5.0 + Math.sin(t * 2.6) * 0.25;
          } else {
            const p = Math.min(1, (t - (totalDur - 0.6)) / 0.6);
            liftY = 5.0 * (1 - p);
          }
          if (callbacks && callbacks.onCasterLift) callbacks.onCasterLift(liftY);

          goldSparkTimer += dt;
          if (goldSparkTimer >= 0.09 && t < totalDur - 0.4) {
            goldSparkTimer = 0;
            vfx.spawnParticleBurst(
              new THREE.Vector3(casterPos.x, liftY + 1.1, casterPos.z),
              0xffd24d,
              6,
              4.5,
              0.55,
              0.42
            );
          }

          for (let i = 0; i < dragonCount; i++) {
            const d = dragons[i];
            if (d.impacted) {
              d.setVisible(false);
              continue;
            }

            if (t < 1.55) {
              // Giai đoạn 1: 10 Rồng Lửa lượn vờn xoắn ốc nhiều tầng quanh cơ thể người chơi
              const a = d.baseAngle + t * 4.6;
              const radius = 3.0 + (i % 2) * 1.15 + Math.sin(t * 3.5 + i) * 0.35;
              const y = liftY + 1.1 + d.tierOffset + Math.sin(t * 4.2 + i * 1.3) * 0.85;
              headPos.set(casterPos.x + Math.cos(a) * radius, y, casterPos.z + Math.sin(a) * radius);
              const nextA = a + 0.34;
              lookPos.set(
                casterPos.x + Math.cos(nextA) * radius,
                y + 0.28,
                casterPos.z + Math.sin(nextA) * radius
              );
              d.coilEndPos.copy(headPos);
              d.updatePose(headPos, lookPos, 1.0, t, 0.36);
            } else if (t < d.diveStart) {
              // Giai đoạn 2: Bay vút lên bầu trời đỏ rực hóa Cự Long Lửa
              const p = Math.min(1, (t - 1.55) / Math.max(0.15, d.diveStart - 1.55));
              const ease = 1 - Math.pow(1 - p, 2);
              const skyAngle = d.baseAngle + 2.8 + p * 1.0;
              const skyX = targetPos.x + Math.cos(skyAngle) * 10.5;
              const skyY = 16.5 + (i % 4) * 1.8;
              const skyZ = targetPos.z + Math.sin(skyAngle) * 10.5;
              headPos.set(
                d.coilEndPos.x + (skyX - d.coilEndPos.x) * ease,
                d.coilEndPos.y + (skyY - d.coilEndPos.y) * ease,
                d.coilEndPos.z + (skyZ - d.coilEndPos.z) * ease
              );
              lookPos.set(headPos.x - Math.sin(skyAngle) * 3, headPos.y + 4 * (1 - p), headPos.z + Math.cos(skyAngle) * 3);
              d.launchPos.copy(headPos);
              d.launchReady = true;
              d.updatePose(headPos, lookPos, 1.0 + ease * 0.95, t, 0.45);
            } else {
              // Giai đoạn 3: 10 Rồng Lửa lần lượt bổ nhào theo đường cong S-curve đánh vào kẻ địch!
              if (!d.launchReady) {
                const skyAngle = d.baseAngle + 3.8;
                d.launchPos.set(targetPos.x + Math.cos(skyAngle) * 10.5, 16.5 + (i % 4) * 1.8, targetPos.z + Math.sin(skyAngle) * 10.5);
                d.launchReady = true;
              }
              const p = Math.min(1, (t - d.diveStart) / (d.diveEnd - d.diveStart));
              const u = p * p;
              const inv = 1 - u;
              const sideAngle = d.baseAngle + 1.1;
              ctrlPos.set(
                (d.launchPos.x + targetPos.x) * 0.5 + Math.cos(sideAngle) * 4.8,
                (d.launchPos.y + targetPos.y) * 0.55,
                (d.launchPos.z + targetPos.z) * 0.5 + Math.sin(sideAngle) * 4.8
              );
              headPos.set(
                inv * inv * d.launchPos.x + 2 * inv * u * ctrlPos.x + u * u * targetPos.x,
                inv * inv * d.launchPos.y + 2 * inv * u * ctrlPos.y + u * u * targetPos.y,
                inv * inv * d.launchPos.z + 2 * inv * u * ctrlPos.z + u * u * targetPos.z
              );
              const uN = Math.min(1, u + 0.08);
              const invN = 1 - uN;
              lookPos.set(
                invN * invN * d.launchPos.x + 2 * invN * uN * ctrlPos.x + uN * uN * targetPos.x,
                invN * invN * d.launchPos.y + 2 * invN * uN * ctrlPos.y + uN * uN * targetPos.y,
                invN * invN * d.launchPos.z + 2 * invN * uN * ctrlPos.z + uN * uN * targetPos.z
              );
              d.updatePose(headPos, lookPos, 1.95, t, 0.56);

              if (p >= 1) {
                d.impacted = true;
                d.setVisible(false);
                vfx.spawnShockwave(targetPos, 0xff4214, 7.2, 0.48);
                vfx.spawnParticleBurst(targetPos, 0xff5a18, 24, 12, 0.8, 0.55);
                if (callbacks && callbacks.onDragonHit) callbacks.onDragonHit(i);
              }
            }
          }
          if (t >= totalDur - 0.05 && callbacks && callbacks.onCasterLift) {
            callbacks.onCasterLift(0);
          }
        },
      });
    }

    /**
     * LÔI DPS Q — THẬP THỦ THẦN LÔI LÃNH ĐỊA:
     * Bầu trời & mặt đất tối sầm. Triệu hồi 10 Bàn Tay Khổng Lồ điêu khắc rõ từng đốt ngón tay
     * (cổ tay, lòng bàn tay, ngón cái & 4 ngón tay có khớp đốt + móng sét) từ trên trời đâm xuống!
     */
    spawnLightningDragonUltimate(casterGetter, targetGetter, callbacks) {
      const vfx = this;
      const root = new THREE.Group();
      this.scene.add(root);

      const initTgt = targetGetter();

      // === 1. 4 LỚP TƯỜNG SẮT KHỔNG LỒ TỪ TỪ DỒN ÉP VÀO KẺ ĐỊCH ===
      const ironMat = new THREE.MeshStandardMaterial({
        color: 0x262b38,
        emissive: 0x120f24,
        emissiveIntensity: 0.55,
        roughness: 0.32,
        metalness: 0.88,
      });
      const ironRimMat = new THREE.MeshStandardMaterial({
        color: 0x454d63,
        emissive: 0x291c59,
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.92,
      });
      const wallRuneMat = new THREE.MeshBasicMaterial({
        color: 0x9c7aff,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
      });
      const wallArcMat = new THREE.MeshBasicMaterial({
        color: 0x8ef2ff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
      });

      const ironWalls = [];
      for (let w = 0; w < 4; w++) {
        const wallAngle = (w * Math.PI) / 2 + Math.PI / 4;
        const wg = new THREE.Group();

        // Thân tường sắt nguyên khối + 4 lớp gờ thép cường lực chồng lớp
        const slab = new THREE.Mesh(new THREE.BoxGeometry(7.2, 8.6, 0.72), ironMat);
        slab.position.y = 4.3;
        wg.add(slab);

        for (let rib = 0; rib < 3; rib++) {
          const ribMesh = new THREE.Mesh(new THREE.BoxGeometry(7.55, 0.42, 0.96), ironRimMat);
          ribMesh.position.y = 1.6 + rib * 2.6;
          wg.add(ribMesh);
        }
        // Hai trụ sắt gia cố hai bên & 5 chông sắt trên đỉnh
        for (let side = -1; side <= 1; side += 2) {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 9.2, 1.05), ironRimMat);
          pillar.position.set(side * 3.55, 4.6, 0);
          wg.add(pillar);
        }
        for (let sp = -2; sp <= 2; sp++) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.45, 4), ironRimMat);
          spike.position.set(sp * 1.45, 9.25, 0);
          wg.add(spike);
        }
        // Phù văn lôi điện khắc sáng mặt trong tường sắt
        const runeFrame = new THREE.Mesh(new THREE.RingGeometry(1.65, 2.05, 6), wallRuneMat);
        runeFrame.position.set(0, 4.5, 0.42);
        const runeCore = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.02, 6), wallArcMat);
        runeCore.position.set(0, 4.5, 0.44);
        const runeV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 6.8, 0.08), wallArcMat);
        runeV.position.set(0, 4.5, 0.42);
        wg.add(runeFrame, runeCore, runeV);

        wg.position.set(
          initTgt.x + Math.cos(wallAngle) * 11.2,
          -9.0,
          initTgt.z + Math.sin(wallAngle) * 11.2
        );
        wg.lookAt(initTgt.x, -9.0, initTgt.z);
        root.add(wg);
        ironWalls.push({ group: wg, angle: wallAngle });
      }

      // === 2. 1 CHƯỞNG ẤN LÔI THẦN KHỔNG LỒ (TẤN CÔNG DỒN DẬP 360 ĐỘ TỪ MỌI PHÍA HƯỚNG XUỐNG) ===
      const palmCoreMat = new THREE.MeshStandardMaterial({
        color: 0x8e6bff,
        emissive: 0x6238ff,
        emissiveIntensity: 1.25,
        transparent: true,
        opacity: 0.92,
        roughness: 0.16,
        metalness: 0.4,
      });
      const palmBrightMat = new THREE.MeshBasicMaterial({
        color: 0xd9faff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sealRingMat = new THREE.MeshBasicMaterial({
        color: 0x9c7aff,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const palmSeal = new THREE.Group();
      // Vòng pháp ấn xoay sau lưng Chưởng Ấn (mặt ấn hướng theo +Z để lookAt(tgt) ép thẳng lòng bàn tay vào địch!)
      const sealHalo = new THREE.Mesh(new THREE.RingGeometry(2.8, 3.35, 32), sealRingMat);
      sealHalo.position.z = -0.35;
      const sealInnerRing = new THREE.Mesh(new THREE.RingGeometry(1.75, 2.05, 8), palmBrightMat);
      sealInnerRing.position.z = -0.25;
      const sealDisc = new THREE.Mesh(
        new THREE.CircleGeometry(3.2, 24),
        new THREE.MeshBasicMaterial({
          map: this._circleTex,
          color: 0x8ef2ff,
          transparent: true,
          opacity: 0.62,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sealDisc.position.z = -0.38;
      palmSeal.add(sealHalo, sealInnerRing, sealDisc);

      // Bàn tay Chưởng Ấn điêu khắc nổi khối (hướng lòng bàn tay về +Z)
      const palmBase = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.4, 0.58), palmCoreMat);
      palmBase.position.set(0, -0.35, 0.1);
      const palmCrest = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), palmBrightMat);
      palmCrest.scale.set(1.0, 1.2, 0.45);
      palmCrest.position.set(0, -0.35, 0.46);
      palmSeal.add(palmBase, palmCrest);

      const palmFingers = [
        { x: -0.92, len: 2.15, r: 0.24, splay: 0.14 },
        { x: -0.32, len: 2.55, r: 0.25, splay: 0.04 },
        { x: 0.30, len: 2.42, r: 0.24, splay: -0.04 },
        { x: 0.90, len: 1.92, r: 0.21, splay: -0.14 },
      ];
      palmFingers.forEach((f) => {
        const fg = new THREE.Group();
        fg.position.set(f.x, 0.85, 0.1);
        fg.rotation.z = f.splay;
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(f.r * 0.72, f.r, f.len, 8), palmCoreMat);
        seg.position.y = f.len * 0.5;
        const tip = new THREE.Mesh(new THREE.SphereGeometry(f.r * 0.85, 8, 8), palmBrightMat);
        tip.position.y = f.len;
        fg.add(seg, tip);
        palmSeal.add(fg);
      });
      // Ngón cái Chưởng Ấn
      const thumbG = new THREE.Group();
      thumbG.position.set(-1.32, -0.25, 0.16);
      thumbG.rotation.z = 0.72;
      const tSeg = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.26, 1.55, 8), palmCoreMat);
      tSeg.position.y = 0.75;
      const tTip = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), palmBrightMat);
      tTip.position.y = 1.55;
      thumbG.add(tSeg, tTip);
      palmSeal.add(thumbG);

      root.add(palmSeal);

      // 10 nhịp đánh liên hoàn 360 độ từ mọi phía hướng xuống (giữ nguyên 10 nhịp -> tổng sát thương không đổi!)
      const strikeCount = 10;
      const strikes = [];
      for (let i = 0; i < strikeCount; i++) {
        const isFinal = i === strikeCount - 1;
        // Phân bố 360 độ đều khắp mọi phía quanh mục tiêu (góc phương vị xoay vòng + góc cao 32°..64°)
        const azim = isFinal ? 0 : (i * (Math.PI * 2) / 9) + (i % 2) * 0.35;
        const elev = isFinal ? Math.PI * 0.47 : (0.52 + (i % 3) * 0.24);
        const startDist = isFinal ? 16.5 : 13.8;
        strikes.push({
          azim,
          elev,
          startDist,
          scale: isFinal ? 1.85 : 1.25,
          startT: 0.35 + i * 0.32,
          dur: isFinal ? 0.42 : 0.30,
          impacted: false,
        });
      }

      let activeBolts = [];
      let boltTimer = 0;
      const totalDur = 4.25;

      function clearBolts() {
        for (let i = 0; i < activeBolts.length; i++) vfx._disposeObject(activeBolts[i]);
        activeBolts.length = 0;
      }

      return this._add({
        obj: root,
        age: 0,
        duration: totalDur,
        update(dt) {
          const t = this.age;
          const target = targetGetter();
          const endFade = t > totalDur - 0.55 ? Math.max(0, (totalDur - t) / 0.55) : 1;

          // 1. Cập nhật 4 lớp tường sắt trồi lên rồi từ từ ép sát dồn vào kẻ địch!
          const riseP = Math.min(1, t / 0.5);
          const crushP = Math.min(1, Math.max(0, (t - 0.35) / (totalDur - 1.0)));
          const wallRadius = 11.2 - Math.pow(crushP, 1.35) * 8.6; // 11.2m -> 2.6m ép sát mục tiêu
          const wallY = -9.0 * (1 - riseP * riseP) - (1 - endFade) * 9.5;
          for (let w = 0; w < 4; w++) {
            const iw = ironWalls[w];
            const wx = target.x + Math.cos(iw.angle) * wallRadius;
            const wz = target.z + Math.sin(iw.angle) * wallRadius;
            iw.group.position.set(wx, wallY, wz);
            iw.group.lookAt(target.x, wallY, target.z);
          }

          // 2. Cập nhật 1 Chưởng Ấn duy nhất biến ảo đánh dồn dập 360 độ từ mọi hướng xuống kẻ địch!
          sealHalo.rotation.z += dt * 5.2;
          sealInnerRing.rotation.z -= dt * 7.5;
          sealDisc.rotation.z += dt * 3.8;

          let activeStrike = null;
          for (let i = 0; i < strikeCount; i++) {
            const st = strikes[i];
            if (t >= st.startT && t <= st.startT + st.dur + 0.08) {
              activeStrike = { st, idx: i };
              break;
            }
            if (t > st.startT + st.dur && !st.impacted) {
              st.impacted = true;
              if (callbacks && callbacks.onHandImpact) callbacks.onHandImpact(i);
            }
          }

          if (activeStrike) {
            const { st, idx } = activeStrike;
            palmSeal.visible = true;
            const p = Math.min(1, (t - st.startT) / st.dur);
            const ease = p * p * p;
            const dist = st.startDist * (1 - ease * 0.86);
            const cosE = Math.cos(st.elev);
            const sx = target.x + Math.cos(st.azim) * cosE * dist;
            const sy = Math.max(1.2, target.y + Math.sin(st.elev) * dist);
            const sz = target.z + Math.sin(st.azim) * cosE * dist;

            palmSeal.position.set(sx, sy, sz);
            palmSeal.lookAt(target.x, Math.max(1.1, target.y), target.z);
            palmSeal.scale.setScalar(st.scale * (0.85 + ease * 0.25) * endFade);

            if (p >= 1 && !st.impacted) {
              st.impacted = true;
              const isFinal = idx === strikeCount - 1;
              vfx.spawnShockwave(target, isFinal ? 0x8ef2ff : 0x9b75ff, isFinal ? 15.0 : 7.5, isFinal ? 0.6 : 0.36);
              vfx.spawnParticleBurst(
                new THREE.Vector3(target.x, 1.5, target.z),
                idx % 2 === 0 ? 0x8ef2ff : 0xb08aff,
                isFinal ? 64 : 26,
                isFinal ? 15 : 11,
                0.78,
                0.55
              );
              if (callbacks && callbacks.onHandImpact) callbacks.onHandImpact(idx);
            }
          } else {
            palmSeal.visible = false;
          }

          // 3. Các tia sét 3D dày sắc nét giáng dồn dập từ bầu trời và từ 4 bức tường sắt vào kẻ địch!
          boltTimer += dt;
          if (boltTimer >= 0.065 && t < totalDur - 0.15) {
            boltTimer = 0;
            clearBolts();
            // 4 tia sét chủ lực giáng thẳng từ bầu trời xuống mục tiêu
            for (let b = 0; b < 4; b++) {
              const a1 = Math.random() * Math.PI * 2;
              const r1 = 1.5 + Math.random() * 9.5;
              const bolt = createThickLightningBolt(
                new THREE.Vector3(target.x + Math.cos(a1) * r1, 18.5, target.z + Math.sin(a1) * r1),
                new THREE.Vector3(target.x + (Math.random() - 0.5) * 2.2, 0.4 + Math.random() * 1.4, target.z + (Math.random() - 0.5) * 2.2),
                b % 2 === 0 ? 0x7ef2ff : 0xa574ff,
                0.095,
                1.55,
                8,
                true
              );
              root.add(bolt);
              activeBolts.push(bolt);
            }
            // 4 tia hồ quang bắn trực tiếp từ 4 bức tường sắt kẹp vào mục tiêu
            for (let w = 0; w < 4; w++) {
              const iw = ironWalls[w];
              const wStart = new THREE.Vector3(
                iw.group.position.x,
                2.2 + Math.random() * 4.5,
                iw.group.position.z
              );
              const wBolt = createThickLightningBolt(
                wStart,
                new THREE.Vector3(target.x + (Math.random() - 0.5) * 1.4, 1.3 + Math.random() * 1.2, target.z + (Math.random() - 0.5) * 1.4),
                w % 2 === 0 ? 0x9cf7ff : 0xb388ff,
                0.072,
                0.95,
                6,
                false
              );
              root.add(wBolt);
              activeBolts.push(wBolt);
            }
          }
          if (t >= totalDur - 0.1) clearBolts();
        },
      });
    }

    /**
     * THỦY DPS E: 3 Nhát chém sóng nước khổng lồ (3x) khóa mục tiêu liên hoàn
     */
    spawnWaterWavesE(casterGetter, targetGetter, onWaveHit, scale) {
      const vfx = this;
      const s = scale || 3.0;
      for (let i = 0; i < 3; i++) {
        const delay = i * 0.16;
        const dummy = new THREE.Group();
        this.scene.add(dummy);
        let launched = false;
        this._add({
          obj: dummy,
          age: 0,
          duration: delay + 0.05,
          update() {
            if (!launched && this.age >= delay) {
              launched = true;
              const start = casterGetter().clone().add(new THREE.Vector3(0, 1.3, 0));
              const waveGroup = new THREE.Group();
              waveGroup.position.copy(start);
              const outerMat = new THREE.MeshBasicMaterial({
                color: i === 2 ? 0x3be8ff : 0x1578ff,
                transparent: true,
                opacity: 0.9,
                side: THREE.DoubleSide,
                blending: THREE.NormalBlending,
                depthWrite: false,
              });
              const coreMat = new THREE.MeshBasicMaterial({
                color: 0xc2f8ff,
                transparent: true,
                opacity: 0.95,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
              });
              const outerArc = new THREE.Mesh(vfx._waveOuterGeo, outerMat);
              outerArc.scale.setScalar(s);
              const coreArc = new THREE.Mesh(vfx._waveCoreGeo, coreMat);
              coreArc.scale.setScalar(s);
              coreArc.position.y = 0.03;
              waveGroup.add(outerArc, coreArc);
              if (targetGetter) waveGroup.lookAt(targetGetter());
              vfx.scene.add(waveGroup);

              let hit = false;
              vfx._add({
                obj: waveGroup,
                age: 0,
                duration: 2.4,
                update(dt) {
                  if (hit) return;
                  const tgt = targetGetter();
                  const dir = vfx._tmpDir.subVectors(tgt, waveGroup.position);
                  const dist = dir.length();
                  waveGroup.lookAt(tgt);
                  const step = 35 * dt;
                  if (dist <= step + 0.95 || this.age >= this.duration) {
                    hit = true;
                    this.age = this.duration;
                    vfx.spawnParticleBurst(tgt, 0x45d6ff, 26, 9.5, 0.72, 0.5);
                    vfx.spawnShockwave(tgt, 0x249bff, 5.5, 0.42);
                    if (onWaveHit) onWaveHit(i);
                    return;
                  }
                  dir.divideScalar(dist);
                  waveGroup.position.addScaledVector(dir, step);
                },
              });
            }
          },
        });
      }
    }

    /**
     * THỦY DPS Q — ĐẠI HỒNG THỦY THẤT SẮC LONG QUYỂN (2X SCALE + BỨC TƯỜNG SÓNG THẦN ĐỔ DỒN DẬP QUANH KHÁN ĐÀI):
     * Hiệu ứng vòi rồng, thác trời và bộ 3 Thủy Quái 7 sắc to gấp 2 lần,
     * bao quanh toàn bộ khán đài là 2 tầng bức tường sóng thần uốn cong cuồn cuộn có bọt trắng
     * đổ dồn dập 360° về trung tâm!
     */
    spawnWaterTsunamiQ(targetGetter, duration, onTick) {
      const vfx = this;
      const root = new THREE.Group();
      this.scene.add(root);

      const totalDur = duration || 4.0;
      const initTgt = targetGetter();
      root.position.set(initTgt.x, 0, initTgt.z);

      // 1. Thác nước từ trên trời đổ thẳng xuống + Cột vòi rồng xoáy (TO GẤP 2 LẦN!)
      const cascadeMat = new THREE.MeshBasicMaterial({
        color: 0x38b6ff,
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const skyWaterfall = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 3.6, 34, 24, 1, true), cascadeMat);
      skyWaterfall.position.y = 17;
      root.add(skyWaterfall);

      const vortexMat = new THREE.MeshBasicMaterial({
        color: 0x1688ff,
        transparent: true,
        opacity: 0.30,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const vortex = new THREE.Mesh(new THREE.CylinderGeometry(11.2, 3.6, 22, 28, 1, true), vortexMat);
      vortex.position.y = 11.0;
      root.add(vortex);

      // Các vòng xoáy bọt nước cầu vồng quanh vòi rồng (2x)
      const RAINBOW_7 = [0xff2a2a, 0xff8c1a, 0xffe629, 0x2be65c, 0x1aa8ff, 0x5252ff, 0xc23bff];
      const vortexRings = [];
      for (let i = 0; i < 6; i++) {
        const rm = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xa6f6ff : RAINBOW_7[i % 7],
          transparent: true,
          opacity: 0.56,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(4.2 + i * 1.45, 0.16, 6, 32), rm);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 2.0 + i * 3.4;
        root.add(ring);
        vortexRings.push({ ring, mat: rm });
      }

      // Hạt nước đổ từ trên trời xuống mặt sân (2x diện tích & dày đặc hơn)
      const dropCount = 240;
      const dropArr = new Float32Array(dropCount * 3);
      for (let i = 0; i < dropCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 8.4;
        dropArr[i * 3] = Math.cos(a) * r;
        dropArr[i * 3 + 1] = Math.random() * 32;
        dropArr[i * 3 + 2] = Math.sin(a) * r;
      }
      const dropGeo = new THREE.BufferGeometry();
      dropGeo.setAttribute('position', new THREE.BufferAttribute(dropArr, 3));
      const dropMat = new THREE.PointsMaterial({
        map: this._glowTex,
        color: 0x99f2ff,
        size: 1.15,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const rainDrops = new THREE.Points(dropGeo, dropMat);
      root.add(rainDrops);

      // 2. CÁC BỨC TƯỜNG SÓNG THẦN QUANH KHÁN ĐÀI ĐỔ DỒN DẬP 360° VỀ TRUNG TÂM (ĐIÊU LUYỆN!)
      // Đặt tại tâm lôi đài (0, 0, 0) để bao trọn vành đai khán đài bát giác
      const arenaWavesRoot = new THREE.Group();
      this.scene.add(arenaWavesRoot);

      const waveBodyMat = new THREE.MeshStandardMaterial({
        color: 0x0c66c8,
        emissive: 0x0b4b9e,
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.78,
        roughness: 0.18,
        metalness: 0.15,
        side: THREE.DoubleSide,
      });
      const waveGlowMat = new THREE.MeshBasicMaterial({
        color: 0x35d4ff,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const waveFoamMat = new THREE.MeshBasicMaterial({
        color: 0xe8fbff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const waveWallGeo = createCurlingWaveGeometry(1.0, Math.PI * 0.28, 1.0, 0.36, 14, 10);
      const waveRings = [];
      // 2 đợt sóng thần nối đuôi nhau liên tục (phase 0 và phase 0.5) đổ ập từ mép khán đài (r=20m) về tâm!
      for (let layer = 0; layer < 2; layer++) {
        const ringGroup = new THREE.Group();
        const segCount = 8;
        for (let s = 0; s < segCount; s++) {
          const ang = (s / segCount) * Math.PI * 2 + layer * (Math.PI / segCount);
          const segPivot = new THREE.Group();
          segPivot.rotation.y = ang;

          const body = new THREE.Mesh(waveWallGeo, waveBodyMat);
          const sheen = new THREE.Mesh(waveWallGeo, waveGlowMat);
          sheen.scale.set(0.985, 1.02, 0.985);

          // Dải bọt sóng trắng xóa cuộn trên đỉnh mào sóng
          const foamArc = new THREE.Mesh(
            new THREE.TorusGeometry(0.68, 0.045, 6, 14, Math.PI * 0.25),
            waveFoamMat
          );
          foamArc.rotation.x = Math.PI / 2;
          foamArc.rotation.z = -Math.PI * 0.125;
          foamArc.position.y = 0.86;

          segPivot.add(body, sheen, foamArc);
          ringGroup.add(segPivot);
        }
        arenaWavesRoot.add(ringGroup);
        waveRings.push({ group: ringGroup, phaseOffset: layer * 0.5 });
      }

      // 3. Cá Mập 7 Sắc Cầu Vồng (2X SCALE!) bơi quanh vòng xoáy
      const rainbowMats = RAINBOW_7.map((c) => new THREE.MeshStandardMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: 0.92,
        roughness: 0.2,
        metalness: 0.25,
      }));
      const shark = new THREE.Group();
      for (let s = 0; s < 7; s++) {
        const ratio = 1 - Math.abs(s - 2.2) / 5.2;
        const rad = Math.max(0.28, 0.95 * ratio);
        const slice = new THREE.Mesh(new THREE.SphereGeometry(rad, 10, 8), rainbowMats[s]);
        slice.scale.set(0.95, 0.85, 1.3);
        slice.position.z = 2.0 - s * 0.72;
        shark.add(slice);
      }
      const dorsalFin = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.9, 4), rainbowMats[0]);
      dorsalFin.position.set(0, 1.15, 0.35);
      dorsalFin.rotation.x = -0.38;
      const pecL = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.85, 4), rainbowMats[2]);
      pecL.position.set(-1.15, -0.22, 0.6);
      pecL.rotation.z = 1.15;
      const pecR = pecL.clone();
      pecR.position.x = 1.15;
      pecR.rotation.z = -1.15;
      const tailTop = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.75, 4), rainbowMats[6]);
      tailTop.position.set(0, 0.52, -2.75);
      tailTop.rotation.x = -0.65;
      const tailBot = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.25, 4), rainbowMats[5]);
      tailBot.position.set(0, -0.35, -2.65);
      tailBot.rotation.x = Math.PI + 0.55;
      shark.add(dorsalFin, pecL, pecR, tailTop, tailBot);
      shark.scale.setScalar(2.0);
      root.add(shark);

      // 4. Rắn Biển 7 Sắc Cầu Vồng (2X SCALE!)
      const serpent = new EasternDragon({
        primaryColor: 0x2be65c,
        bellyColor: 0xfff59d,
        eyeColor: 0xffffff,
        hornColor: 0xff8c1a,
        rainbow: true,
        scale: 1.42,
        segmentCount: 16,
        segSpacing: 0.78,
      });

      // 5. Rồng Nước 7 Sắc Cầu Vồng (2X SCALE!)
      const waterDragon = new EasternDragon({
        primaryColor: 0x1aa8ff,
        bellyColor: 0xffffff,
        eyeColor: 0xffffff,
        hornColor: 0xffe629,
        rainbow: true,
        scale: 1.95,
        segmentCount: 20,
        segSpacing: 0.84,
      });

      const extraCleanup = new THREE.Group();
      extraCleanup.add(serpent.root, waterDragon.root, arenaWavesRoot);
      this.scene.add(extraCleanup);

      const headPos = new THREE.Vector3();
      const lookPos = new THREE.Vector3();
      let tickTimer = 0.25;
      let foamTimer = 0;

      return this._add({
        obj: root,
        extraObj: extraCleanup,
        age: 0,
        duration: totalDur,
        update(dt) {
          const t = this.age;
          const tgt = targetGetter();
          root.position.set(tgt.x, 0, tgt.z);

          skyWaterfall.rotation.y += dt * 3.8;
          vortex.rotation.y += dt * 5.6;
          for (let i = 0; i < vortexRings.length; i++) {
            vortexRings[i].ring.rotation.z += dt * (4.5 + i * 1.3);
          }

          // Các bức tường sóng thần quanh khán đài cuồn cuộn dâng cao và đổ dồn dập về trung tâm!
          const endFade = t > totalDur - 0.6 ? Math.max(0, (totalDur - t) / 0.6) : 1;
          for (let l = 0; l < waveRings.length; l++) {
            const wr = waveRings[l];
            const cycle = (t * 0.78 + wr.phaseOffset) % 1;
            // Sóng cuộn từ vành đai khán đài (R=20m) lao dồn dập vào trung tâm (R=5.2m)
            const curR = 20.5 - Math.pow(cycle, 1.25) * 15.3;
            // Chiều cao sóng dâng vọt lên 11.5m ở giữa đường rồi ập xuống bọt trắng ở tâm!
            const swell = Math.sin(cycle * Math.PI);
            const curH = Math.max(0.4, (2.2 + swell * 9.8) * endFade);
            wr.group.scale.set(curR, curH, curR);
            wr.group.rotation.y = t * (l === 0 ? 0.35 : -0.32);
          }

          // Bọt sóng văng tung tóe liên tục quanh vòng sóng ập vào tâm
          foamTimer += dt;
          if (foamTimer >= 0.22 && t < totalDur - 0.4) {
            foamTimer = 0;
            const fa = Math.random() * Math.PI * 2;
            vfx.spawnParticleBurst(
              new THREE.Vector3(Math.cos(fa) * 9.5, 2.2, Math.sin(fa) * 9.5),
              0xcaf8ff,
              14,
              9.0,
              0.72,
              0.42
            );
          }

          // Nước từ trời đổ xuống ào ạt
          const arr = dropGeo.attributes.position.array;
          for (let i = 0; i < dropCount; i++) {
            arr[i * 3 + 1] -= dt * (24 + (i % 5) * 4.5);
            if (arr[i * 3 + 1] < 0.2) arr[i * 3 + 1] = 28 + Math.random() * 5;
          }
          dropGeo.attributes.position.needsUpdate = true;

          // Cá Mập 7 sắc (2x) bơi quay vòng xoáy rộng
          const sA = t * 4.0;
          const sR = 8.8;
          const sY = 5.4 + Math.sin(t * 4.2) * 1.8;
          shark.position.set(Math.cos(sA) * sR, sY, Math.sin(sA) * sR);
          shark.lookAt(tgt.x + Math.cos(sA + 0.4) * sR, sY, tgt.z + Math.sin(sA + 0.4) * sR);

          // Rắn 7 sắc (2x) uốn lượn tầng thấp quanh vòng xoáy
          const rA = t * 4.8 + 2.1;
          const rR = 7.4;
          const rY = 3.0 + Math.sin(t * 5.2) * 1.4;
          headPos.set(tgt.x + Math.cos(rA) * rR, rY, tgt.z + Math.sin(rA) * rR);
          lookPos.set(tgt.x + Math.cos(rA + 0.42) * rR, rY + 0.35, tgt.z + Math.sin(rA + 0.42) * rR);
          serpent.updatePose(headPos, lookPos, 1.0, t, 0.52);

          // Rồng 7 sắc (2x) uốn xoáy tầng cao quanh vòi rồng
          const wA = -t * 4.2 + 4.2;
          const wR = 9.4;
          const wY = 10.6 + Math.sin(t * 3.6) * 3.0;
          headPos.set(tgt.x + Math.cos(wA) * wR, wY, tgt.z + Math.sin(wA) * wR);
          lookPos.set(tgt.x + Math.cos(wA - 0.42) * wR, wY + 0.55, tgt.z + Math.sin(wA - 0.42) * wR);
          waterDragon.updatePose(headPos, lookPos, 1.0, t, 0.56);

          tickTimer += dt;
          if (tickTimer >= 0.62) {
            tickTimer -= 0.62;
            vfx.spawnParticleBurst(new THREE.Vector3(tgt.x, 2.8, tgt.z), 0x52e5ff, 38, 13.5, 0.92, 0.56);
            vfx.spawnShockwave(tgt, 0x2490ff, 12.5, 0.48);
            if (onTick) onTick();
          }

          if (t > totalDur - 0.6) {
            cascadeMat.opacity = endFade * 0.36;
            vortexMat.opacity = endFade * 0.30;
            dropMat.opacity = endFade * 0.88;
            waveBodyMat.opacity = endFade * 0.78;
            waveGlowMat.opacity = endFade * 0.42;
            waveFoamMat.opacity = endFade * 0.92;
            for (let i = 0; i < vortexRings.length; i++) vortexRings[i].mat.opacity = endFade * 0.56;
          }
        },
      });
    }

    /**
     * MỘC DPS E: Dây leo gai khổng lồ (3x) trồi lên từ mặt đất trói chân địch
     */
    spawnWoodVinesE(targetPos, duration, scale) {
      const s = scale || 2.6;
      const root = new THREE.Group();
      root.position.set(targetPos.x, 0, targetPos.z);

      const vineMat = new THREE.MeshStandardMaterial({
        color: 0x2bbf66,
        emissive: 0x166e3a,
        emissiveIntensity: 0.72,
        roughness: 0.55,
      });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const thorn = new THREE.Mesh(new THREE.ConeGeometry(0.24 * s * 0.5, 2.6 * s * 0.65, 6), vineMat);
        thorn.position.set(Math.cos(a) * 1.35, 1.35, Math.sin(a) * 1.35);
        thorn.rotation.z = Math.cos(a) * 0.36;
        thorn.rotation.x = -Math.sin(a) * 0.36;
        root.add(thorn);
      }
      this.scene.add(root);
      this.spawnShockwave(targetPos, 0x55f08e, 6.2, 0.48);
      this.spawnParticleBurst(new THREE.Vector3(targetPos.x, 1.2, targetPos.z), 0x6bffa3, 30, 8.0, 0.65, 0.58);

      return this._add({
        obj: root,
        age: 0,
        duration: duration || 1.5,
        update() {
          const p = Math.min(1, this.age / 0.2);
          root.scale.set(1, p, 1);
        },
      });
    }

    /**
     * Lá kiếm xanh ngọc khóa mục tiêu (cho Mộc DPS Q)
     */
    spawnWoodLeafBlade(startPos, targetGetter, speed, onHit) {
      const group = new THREE.Group();
      group.position.copy(startPos);

      const bladeHolder = new THREE.Group();
      const leafMat = new THREE.MeshStandardMaterial({
        color: 0x3bf08a,
        emissive: 0x1dd46e,
        emissiveIntensity: 1.25,
        roughness: 0.24,
        metalness: 0.2,
        side: THREE.DoubleSide,
      });
      const leafMesh = new THREE.Mesh(this._leafBladeGeo, leafMat);

      const auraMat = new THREE.MeshBasicMaterial({
        color: 0x80ffbc,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const auraMesh = new THREE.Mesh(this._leafBladeGeo, auraMat);
      auraMesh.scale.set(1.26, 1, 1.14);

      const spineMat = new THREE.MeshBasicMaterial({ color: 0xeafff2 });
      const spineMesh = new THREE.Mesh(this._leafSpineGeo, spineMat);

      bladeHolder.add(leafMesh, auraMesh, spineMesh);
      bladeHolder.rotation.z = Math.random() * Math.PI;
      group.add(bladeHolder);
      if (targetGetter) group.lookAt(targetGetter());
      this.scene.add(group);

      const vfx = this;
      let hitDone = false;
      return this._add({
        obj: group,
        age: 0,
        duration: 2.6,
        update(dt) {
          if (hitDone) return;
          const target = targetGetter();
          const toTarget = vfx._tmpDir.subVectors(target, group.position);
          const dist = toTarget.length();
          const step = (speed || 34) * dt;
          group.lookAt(target);
          bladeHolder.rotation.z += dt * 7.5;
          if (dist <= step + 0.65 || this.age >= this.duration) {
            hitDone = true;
            this.age = this.duration;
            vfx.spawnParticleBurst(target, 0x63f29a, 14, 5.6, 0.44, 0.36);
            if (onHit) onHit();
            return;
          }
          toTarget.divideScalar(dist);
          group.position.addScaledVector(toTarget, step);
        },
      });
    }

    /**
     * MỘC DPS Q — THÁI CỔ LINH THỤ & TỨ NHÃN HƯ KHÔNG LÃNH ĐỊA:
     * Triệu hồi Đại Cổ Thụ khổng lồ, người chơi bay từ từ tới trước tán cây -> xé toạc vùng không gian
     * trước mặt -> triệu hồi 4 con mắt khổng lồ trên bầu trời nhìn xuống kẻ địch -> bắn dây leo trói chặt
     * rồi kích nổ tung!
     */
    spawnWoodTreeQ(casterGetter, targetGetter, duration, callbacks) {
      const vfx = this;
      const root = new THREE.Group();
      this.scene.add(root);

      const totalDur = duration || 4.5;
      const initCast = casterGetter();
      const initTgt = targetGetter();
      const dx0 = initTgt.x - initCast.x;
      const dz0 = initTgt.z - initCast.z;
      const len0 = Math.max(0.01, Math.hypot(dx0, dz0));
      const fwdX = dx0 / len0;
      const fwdZ = dz0 / len0;

      // 1. Đại Cổ Thụ Khổng Lồ (cao 18m) đặt PHÍA SAU LƯNG NGƯỜI CHƠI (thay vì trung tâm sân)!
      const treeGroup = new THREE.Group();
      let treeX = initCast.x - fwdX * 4.8;
      let treeZ = initCast.z - fwdZ * 4.8;
      const treeR = Math.hypot(treeX, treeZ);
      if (treeR > 16.2) {
        treeX = (treeX / treeR) * 16.2;
        treeZ = (treeZ / treeR) * 16.2;
      }
      treeGroup.position.set(treeX, 0, treeZ);
      treeGroup.lookAt(initTgt.x, 0, initTgt.z);
      const greenDomainMat = new THREE.MeshBasicMaterial({
        color: 0x1ee678,
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
        depthWrite: false,
      });
      const greenDome = new THREE.Mesh(new THREE.SphereGeometry(28, 24, 16), greenDomainMat);
      root.add(greenDome);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3f2b19, roughness: 0.86 });
      const canopyMat = new THREE.MeshStandardMaterial({
        color: 0x3ef289,
        emissive: 0x1ca858,
        emissiveIntensity: 0.78,
        transparent: true,
        opacity: 0.9,
        flatShading: true,
      });
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 2.5, 12.5, 10), trunkMat);
      trunk.position.y = 6.2;
      treeGroup.add(trunk);
      // Bộ rễ cổ thụ bám chặt mặt sân phía sau lưng người chơi
      for (let rt = 0; rt < 6; rt++) {
        const ra = (rt / 6) * Math.PI * 2;
        const rootMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.75, 4.2, 6), trunkMat);
        rootMesh.position.set(Math.cos(ra) * 2.1, 0.95, Math.sin(ra) * 2.1);
        rootMesh.rotation.z = -Math.cos(ra) * 1.05;
        rootMesh.rotation.x = Math.sin(ra) * 1.05;
        treeGroup.add(rootMesh);
      }
      for (let b = 0; b < 5; b++) {
        const a = (b * Math.PI * 2) / 5;
        const bough = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.72, 6.2, 7), trunkMat);
        bough.position.set(Math.cos(a) * 2.4, 10.6, Math.sin(a) * 2.4);
        bough.rotation.z = -Math.cos(a) * 0.75;
        bough.rotation.x = Math.sin(a) * 0.75;
        treeGroup.add(bough);
        const leafCluster = new THREE.Mesh(new THREE.DodecahedronGeometry(3.8, 1), canopyMat);
        leafCluster.position.set(Math.cos(a) * 4.4, 12.4 + (b % 2) * 1.4, Math.sin(a) * 4.4);
        treeGroup.add(leafCluster);
      }
      const crownCanopy = new THREE.Mesh(new THREE.DodecahedronGeometry(5.2, 1), canopyMat);
      crownCanopy.position.y = 14.5;
      treeGroup.add(crownCanopy);
      root.add(treeGroup);

      // 2. Vết Xé Toạc Không Gian trước mặt người chơi
      const riftGroup = new THREE.Group();
      riftGroup.position.set(initCast.x + fwdX * 2.8, 4.4, initCast.z + fwdZ * 2.8);
      riftGroup.lookAt(initTgt.x, 4.4, initTgt.z);
      const riftShape = new THREE.Shape();
      riftShape.moveTo(0, 3.2);
      riftShape.lineTo(0.85, 1.1);
      riftShape.lineTo(0.35, 0.2);
      riftShape.lineTo(0.95, -0.8);
      riftShape.lineTo(0, -3.2);
      riftShape.lineTo(-0.9, -0.9);
      riftShape.lineTo(-0.35, 0.1);
      riftShape.lineTo(-0.85, 1.2);
      riftShape.closePath();
      const riftCore = new THREE.Mesh(
        new THREE.ShapeGeometry(riftShape),
        new THREE.MeshBasicMaterial({ color: 0x05020a, side: THREE.DoubleSide })
      );
      const riftEdge = new THREE.Mesh(
        new THREE.ShapeGeometry(riftShape),
        new THREE.MeshBasicMaterial({
          color: 0x58ff9e,
          transparent: true,
          opacity: 0.75,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        })
      );
      riftEdge.scale.set(1.32, 1.14, 1);
      riftEdge.position.z = -0.04;
      riftGroup.add(riftCore, riftEdge);
      riftGroup.scale.set(0.01, 0.01, 1);
      riftGroup.visible = false;
      root.add(riftGroup);

      // 3. 4 Con Mắt Khổng Lồ trên bầu trời nhìn xuống kẻ địch!
      const skyEyes = [];
      const eyeScleraMat = new THREE.MeshBasicMaterial({ color: 0x0b1a14, side: THREE.DoubleSide });
      const eyeIrisMat = new THREE.MeshBasicMaterial({ color: 0x52ff96 });
      const eyePupilMat = new THREE.MeshBasicMaterial({ color: 0x050908 });
      const eyeRimMat = new THREE.MeshBasicMaterial({ color: 0xb8ffd6, side: THREE.DoubleSide });

      const eyeShape = new THREE.Shape();
      eyeShape.moveTo(-2.6, 0);
      eyeShape.quadraticCurveTo(0, 1.65, 2.6, 0);
      eyeShape.quadraticCurveTo(0, -1.65, -2.6, 0);
      const eyeGeo = new THREE.ShapeGeometry(eyeShape, 16);

      const eyeOffsets = [
        [-7.2, 13.5, -2.5],
        [-2.5, 15.2, -3.5],
        [2.5, 15.2, -3.5],
        [7.2, 13.5, -2.5],
      ];
      for (let i = 0; i < 4; i++) {
        const eg = new THREE.Group();
        const sclera = new THREE.Mesh(eyeGeo, eyeScleraMat);
        const rim = new THREE.Mesh(eyeGeo, eyeRimMat);
        rim.scale.set(1.08, 1.15, 1);
        rim.position.z = -0.05;
        const irisGroup = new THREE.Group();
        const iris = new THREE.Mesh(new THREE.CircleGeometry(0.95, 20), eyeIrisMat);
        iris.position.z = 0.06;
        const pupil = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 1.45), eyePupilMat);
        pupil.position.z = 0.12;
        irisGroup.add(iris, pupil);
        eg.add(sclera, rim, irisGroup);
        const basePos = new THREE.Vector3(
          initTgt.x + eyeOffsets[i][0],
          eyeOffsets[i][1],
          initTgt.z + eyeOffsets[i][2]
        );
        eg.position.copy(basePos);
        eg.userData.basePos = basePos;
        eg.userData.irisGroup = irisGroup;
        eg.scale.set(1, 0.01, 1);
        eg.visible = false;
        root.add(eg);
        skyEyes.push(eg);
      }

      // 4. Dây leo bắn từ 4 con mắt trên trời + 10 dây leo gai trồi lên từ dưới đất xung quanh 360° lao tới trói chặt kẻ địch rồi nổ tung!
      let vinesSpawned = false;
      let exploded = false;
      const vineGroup = new THREE.Group();
      root.add(vineGroup);
      const groundVines = [];

      return this._add({
        obj: root,
        age: 0,
        duration: totalDur,
        update(dt) {
          const t = this.age;
          const tgt = targetGetter();

          // Cổ thụ mọc lên mạnh mẽ phía sau lưng người chơi
          const treeGrow = Math.min(1, t / 0.65);
          const endFade = t > totalDur - 0.6 ? Math.max(0, (totalDur - t) / 0.6) : 1;
          treeGroup.scale.setScalar(treeGrow * endFade);
          crownCanopy.rotation.y += dt * 0.4;

          // Người chơi bay từ từ lên phía trước Đại Cổ Thụ
          let liftY = 0;
          if (t < 1.1) {
            liftY = (t / 1.1) * 4.0;
          } else if (t < totalDur - 0.6) {
            liftY = 4.0 + Math.sin(t * 2.5) * 0.2;
          } else {
            liftY = 4.0 * Math.max(0, (totalDur - t) / 0.6);
          }
          if (callbacks && callbacks.onCasterLift) callbacks.onCasterLift(liftY);

          // Pha 2 (0.85 -> 2.3s): Xé toạc không gian & 4 Con Mắt Khổng Lồ mở ra DI CHUYỂN ĐỘNG ĐẬY QUÉT NHÌN trước khi tấn công!
          if (t >= 0.8) {
            riftGroup.visible = true;
            const rp = Math.min(1, (t - 0.8) / 0.42);
            riftGroup.scale.set(rp * endFade, rp * endFade, 1);
          }
          if (t >= 1.05) {
            const ep = Math.min(1, (t - 1.05) / 0.42);
            for (let i = 0; i < 4; i++) {
              const eg = skyEyes[i];
              eg.visible = true;
              eg.scale.set(endFade, Math.max(0.02, ep * endFade), 1);
              const bp = eg.userData.basePos;
              const ig = eg.userData.irisGroup;
              if (t < 2.3) {
                // Động đậy lơ lửng & liếc tròng mắt trái-phải-xuống đầy sống động trước khi khóa mục tiêu!
                eg.position.set(
                  bp.x + Math.sin(t * 4.5 + i * 1.6) * 0.95,
                  bp.y + Math.cos(t * 3.8 + i * 1.2) * 0.72,
                  bp.z
                );
                ig.position.set(
                  Math.sin(t * 7.2 + i * 2.1) * 0.65,
                  Math.cos(t * 5.6 + i) * 0.32,
                  0
                );
              } else {
                // Khóa cứng tròng mắt nhìn chằm chằm vào kẻ địch để bắn dây leo!
                eg.position.lerp(bp, Math.min(1, dt * 8));
                ig.position.lerp(vfx._tmpVec.set(0, 0, 0), Math.min(1, dt * 12));
              }
              eg.lookAt(tgt.x, 1.2, tgt.z);
            }
          }

          // Pha 3 (2.3s): Bắn dây leo từ 4 con mắt trên trời + 10 dây leo dưới mặt đất xung quanh 360° lao vào quấn trói kẻ địch!
          if (t >= 2.3 && !vinesSpawned) {
            vinesSpawned = true;
            const vineMat = new THREE.MeshStandardMaterial({
              color: 0x32eb7e,
              emissive: 0x1ba352,
              emissiveIntensity: 0.95,
              roughness: 0.36,
            });
            const darkVineMat = new THREE.MeshStandardMaterial({
              color: 0x199e4e,
              emissive: 0x147a3c,
              emissiveIntensity: 0.75,
              roughness: 0.45,
            });
            // 4 dây leo từ 4 con mắt trên trời
            for (let i = 0; i < 4; i++) {
              const startP = skyEyes[i].position.clone();
              const midP = startP.clone().lerp(new THREE.Vector3(tgt.x, 1.3, tgt.z), 0.5);
              midP.x += (i % 2 === 0 ? -1.8 : 1.8);
              const curve = new THREE.CatmullRomCurve3([startP, midP, new THREE.Vector3(tgt.x, 1.3, tgt.z)]);
              const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.22, 6, false), vineMat);
              vineGroup.add(tube);
            }
            // 10 dây leo gai trồi từ dưới đất ở các hướng xung quanh (360°) bò lao tới quấn xoắn từ dưới thân lên trói chặt!
            for (let g = 0; g < 10; g++) {
              const ang = (g / 10) * Math.PI * 2 + (g % 2) * 0.18;
              const startR = 5.2 + (g % 3) * 1.1;
              const p0 = new THREE.Vector3(tgt.x + Math.cos(ang) * startR, -0.25, tgt.z + Math.sin(ang) * startR);
              const p1 = new THREE.Vector3(
                tgt.x + Math.cos(ang + 0.14) * (startR * 0.62),
                0.75 + (g % 2) * 0.35,
                tgt.z + Math.sin(ang + 0.14) * (startR * 0.62)
              );
              const p2 = new THREE.Vector3(
                tgt.x + Math.cos(ang + 0.48) * 1.25,
                0.45 + (g % 3) * 0.42,
                tgt.z + Math.sin(ang + 0.48) * 1.25
              );
              const p3 = new THREE.Vector3(
                tgt.x + Math.cos(ang + 1.55) * 0.88,
                1.15 + (g % 4) * 0.32,
                tgt.z + Math.sin(ang + 1.55) * 0.88
              );
              const p4 = new THREE.Vector3(
                tgt.x + Math.cos(ang + 2.75) * 0.78,
                1.75 + (g % 3) * 0.28,
                tgt.z + Math.sin(ang + 2.75) * 0.78
              );
              const gCurve = new THREE.CatmullRomCurve3([p0, p1, p2, p3, p4]);
              const gGeo = new THREE.TubeGeometry(gCurve, 28, 0.16, 6, false);
              const totalIndices = gGeo.index ? gGeo.index.count : gGeo.attributes.position.count;
              gGeo.setDrawRange(0, 0);
              const gMesh = new THREE.Mesh(gGeo, g % 2 === 0 ? vineMat : darkVineMat);
              vineGroup.add(gMesh);
              groundVines.push({ geo: gGeo, totalIndices, delay: (g % 5) * 0.04 });

              // Vòng đất vỡ phát sáng nơi dây leo trồi lên
              const eruptRing = new THREE.Mesh(
                new THREE.RingGeometry(0.22, 0.52, 12),
                new THREE.MeshBasicMaterial({
                  color: 0x5effa3,
                  transparent: true,
                  opacity: 0.72,
                  side: THREE.DoubleSide,
                  blending: THREE.AdditiveBlending,
                  depthWrite: false,
                })
              );
              eruptRing.rotation.x = -Math.PI / 2;
              eruptRing.position.set(p0.x, 0.06, p0.z);
              vineGroup.add(eruptRing);
            }
            // Vòng dây leo siết chặt quanh thân kẻ địch
            for (let c = 0; c < 4; c++) {
              const coil = new THREE.Mesh(new THREE.TorusGeometry(1.08 - c * 0.06, 0.14, 6, 18), vineMat);
              coil.rotation.x = Math.PI / 2 + (c - 1.5) * 0.22;
              coil.position.set(tgt.x, 0.45 + c * 0.46, tgt.z);
              vineGroup.add(coil);
            }
            if (callbacks && callbacks.onBind) callbacks.onBind();
          }

          // Hiệu ứng 10 dây leo dưới đất trườn bò nhanh từ xung quanh lao vào quấn chặt mục tiêu!
          if (vinesSpawned && !exploded && groundVines.length > 0) {
            const vineT = t - 2.3;
            for (let g = 0; g < groundVines.length; g++) {
              const gv = groundVines[g];
              const gp = Math.min(1, Math.max(0, (vineT - gv.delay) / 0.42));
              const ease = 1 - Math.pow(1 - gp, 2);
              gv.geo.setDrawRange(0, Math.floor(gv.totalIndices * ease));
            }
          }

          // Pha 4 (3.35s): Dây leo & 4 con mắt kích nổ tung kẻ địch!
          if (t >= 3.35 && !exploded) {
            exploded = true;
            vineGroup.visible = false;
            vfx.spawnShockwave(tgt, 0x58ff9e, 13.5, 0.65);
            vfx.spawnShockwave(tgt, 0xe8fff0, 8.5, 0.48);
            vfx.spawnParticleBurst(new THREE.Vector3(tgt.x, 1.6, tgt.z), 0x58ff9e, 60, 15, 0.9, 0.8);
            vfx.spawnParticleBurst(new THREE.Vector3(tgt.x, 1.6, tgt.z), 0xffffff, 30, 11, 0.7, 0.6);
            if (callbacks && callbacks.onExplode) callbacks.onExplode();
          }

          if (t >= totalDur - 0.05 && callbacks && callbacks.onCasterLift) {
            callbacks.onCasterLift(0);
          }
        },
      });
    }

    /**
     * BĂNG DPS E: 5 Mảnh Băng Tinh khổng lồ (3x) khóa mục tiêu
     */
    spawnIceShardsE(casterPos, targetGetter, onShardHit, scale) {
      const vfx = this;
      const s = scale || 2.8;
      for (let i = 0; i < 5; i++) {
        const offsetAngle = (i - 2) * 0.48;
        const start = new THREE.Vector3(
          casterPos.x + Math.cos(offsetAngle) * 2.2,
          2.0 + Math.abs(i - 2) * 0.32,
          casterPos.z + Math.sin(offsetAngle) * 2.2
        );
        const shard = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.25 * s, 0),
          new THREE.MeshStandardMaterial({
            color: 0xc2f5ff,
            emissive: 0x55ccff,
            emissiveIntensity: 1.2,
            roughness: 0.1,
          })
        );
        shard.scale.set(0.55, 0.55, 2.4);
        shard.position.copy(start);
        this.scene.add(shard);

        const delay = i * 0.065;
        let hit = false;
        this._add({
          obj: shard,
          age: 0,
          duration: 2.6,
          update(dt) {
            if (hit) return;
            const tgt = targetGetter();
            shard.lookAt(tgt);
            if (this.age < delay) return;
            const dir = vfx._tmpDir.subVectors(tgt, shard.position);
            const dist = dir.length();
            const step = 36 * dt;
            if (dist <= step + 0.9 || this.age >= this.duration) {
              hit = true;
              this.age = this.duration;
              vfx.spawnParticleBurst(tgt, 0xa8ecff, 18, 8.5, 0.62, 0.42);
              if (onShardHit) onShardHit(i);
              return;
            }
            dir.divideScalar(dist);
            shard.position.addScaledVector(dir, step);
          },
        });
      }
    }

    /**
     * BĂNG DPS Q — THÁI CỰC ÂM DƯƠNG BĂNG LONG KIẾM TRẬN:
     * Phía trên bầu trời triệu hồi Vòng Tròn Thái Cực Âm Dương Bát Quái Trung Hoa xoay tròn,
     * 4 đại kiếm đầu rồng trắng cắm xuống rồi xoay cực nhanh tạo lốc xoáy tinh xảo với
     * Băng Long cuộn xoáy mượt mà từ mặt đất hướng thẳng lên trời,
     * sau đó 4 đại kiếm + 10 băng kiếm nhỏ bố trí theo mặt cầu 3D (Oxyz) đồng loạt đâm xuyên từ mọi phía!
     */
    spawnIcePillarQ(targetGetter, callbacks) {
      const vfx = this;
      const root = new THREE.Group();
      this.scene.add(root);

      const totalDur = 4.65;
      const initTgt = targetGetter();
      root.position.set(initTgt.x, 0, initTgt.z);

      const iceBladeMat = new THREE.MeshStandardMaterial({
        color: 0xe6faff,
        emissive: 0x70d6ff,
        emissiveIntensity: 0.88,
        roughness: 0.1,
        metalness: 0.25,
      });
      const whiteDragonMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xc2f2ff,
        emissiveIntensity: 0.92,
        roughness: 0.14,
      });

      // === 1. VÒNG TRÒN THÁI CỰC ÂM DƯƠNG BÁT QUÁI TRUNG HOA XOAY TRÊN BẦU TRỜI ===
      const yinYangGroup = new THREE.Group();
      yinYangGroup.position.set(0, 14.5, 0);
      const yinYangMat = new THREE.MeshBasicMaterial({
        map: this._yinYangTex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const yinYangDisc = new THREE.Mesh(new THREE.CircleGeometry(9.6, 48), yinYangMat);
      yinYangDisc.rotation.x = Math.PI / 2;
      const yinYangHaloMat = new THREE.MeshBasicMaterial({
        color: 0x9cf0ff,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const yinYangOuterRing = new THREE.Mesh(new THREE.RingGeometry(9.8, 10.45, 48), yinYangHaloMat);
      yinYangOuterRing.rotation.x = Math.PI / 2;
      const yinYangOctRing = new THREE.Mesh(new THREE.RingGeometry(10.8, 11.15, 8), yinYangHaloMat);
      yinYangOctRing.rotation.x = Math.PI / 2;
      yinYangGroup.add(yinYangDisc, yinYangOuterRing, yinYangOctRing);
      yinYangGroup.scale.setScalar(0.01);
      root.add(yinYangGroup);

      // === 2. 4 THANH ĐẠI KIẾM ĐẦU RỒNG TRẮNG ===
      const swordOrbitGroup = new THREE.Group();
      root.add(swordOrbitGroup);
      const swords = [];

      function buildDragonIceSword() {
        const sg = new THREE.Group();
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.68, 6.8, 0.22), iceBladeMat);
        blade.position.y = 0;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.8, 4), iceBladeMat);
        tip.rotation.x = Math.PI;
        tip.rotation.y = Math.PI / 4;
        tip.position.y = -4.3;
        const guard = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.36, 0.5), whiteDragonMat);
        guard.position.y = 3.5;
        const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 1.5, 8), whiteDragonMat);
        hilt.position.y = 4.4;
        sg.add(blade, tip, guard, hilt);

        const dHead = new THREE.Group();
        dHead.position.y = -2.4;
        const snout = new THREE.Mesh(new THREE.ConeGeometry(0.68, 2.3, 6), whiteDragonMat);
        snout.rotation.x = Math.PI;
        snout.position.y = -0.8;
        const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 0), whiteDragonMat);
        skull.position.y = 0.4;
        const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.4, 5), iceBladeMat);
        hornL.position.set(-0.62, 1.1, 0);
        hornL.rotation.z = 0.45;
        const hornR = hornL.clone();
        hornR.position.x = 0.62;
        hornR.rotation.z = -0.45;
        const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0x38d9ff }));
        eyeL.position.set(-0.48, 0.2, 0.55);
        const eyeR = eyeL.clone();
        eyeR.position.x = 0.48;
        dHead.add(snout, skull, hornL, hornR, eyeL, eyeR);
        sg.add(dHead);

        return { group: sg, dragonHead: dHead };
      }

      // 4 đại kiếm có thêm góc cao 3D (phi) ở pha đâm xuyên Oxyz (từ trên chéo, ngang và dưới chéo)
      const swordAngles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
      const swordElevs3D = [0.48, -0.22, 0.56, 0.16];
      for (let i = 0; i < 4; i++) {
        const sw = buildDragonIceSword();
        sw.angle = swordAngles[i];
        sw.elev3D = swordElevs3D[i];
        sw.group.position.set(Math.cos(sw.angle) * 4.4, 24, Math.sin(sw.angle) * 4.4);
        swordOrbitGroup.add(sw.group);
        swords.push(sw);
      }

      // === 3. 10 CÂY BĂNG KIẾM NHỎ BỐ TRÍ THEO MẶT CẦU 3D (Oxyz) TẤN CÔNG TỪ MỌI PHÍA ===
      const smallSwordGroup = new THREE.Group();
      smallSwordGroup.visible = false;
      root.add(smallSwordGroup);
      const smallSwords = [];
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      for (let j = 0; j < 10; j++) {
        const sg = new THREE.Group();
        const sBlade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.2, 0.09), iceBladeMat);
        const sTip = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.85, 4), iceBladeMat);
        sTip.rotation.x = Math.PI;
        sTip.rotation.y = Math.PI / 4;
        sTip.position.y = -2.0;
        const sGuard = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.14, 0.18), whiteDragonMat);
        sGuard.position.y = 1.65;
        sg.add(sBlade, sTip, sGuard);

        // Tọa độ cầu 3D Oxyz (Fibonacci sphere dome: từ góc thấp -24° đến đỉnh cao +72° quanh 360°)
        const phi = -0.42 + (j / 9) * 1.68; // góc cao 3D (elevation)
        const theta = j * goldenAngle * 2.1; // góc phương vị 360° (azimuth)
        const dir3D = new THREE.Vector3(
          Math.cos(phi) * Math.cos(theta),
          Math.sin(phi),
          Math.cos(phi) * Math.sin(theta)
        ).normalize();

        smallSwordGroup.add(sg);
        smallSwords.push({
          group: sg,
          dir3D,
          launchDelay: j * 0.038,
          hit: false,
        });
      }

      // === 4. VÒNG XOÁY BÃO TUYẾT TINH XẢO + BĂNG LONG XOÁY DẦN TỪ MẶT ĐẤT HƯỚNG LÊN TRỜI ===
      const tornadoGroup = new THREE.Group();
      const ribbonMats = [];
      // 6 dải lụa gió băng xoắn ốc mượt mà vươn dần từ mặt đất lên bầu trời (thay thế khối trụ thô)
      for (let r = 0; r < 6; r++) {
        const baseA = (r / 6) * Math.PI * 2;
        const pts = [];
        for (let step = 0; step <= 26; step++) {
          const u = step / 26;
          const ang = baseA + u * Math.PI * 4.2;
          const rad = 1.35 + Math.pow(u, 1.15) * 4.8;
          const y = 0.25 + u * 12.6;
          pts.push(new THREE.Vector3(Math.cos(ang) * rad, y, Math.sin(ang) * rad));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const rMat = new THREE.MeshBasicMaterial({
          color: r % 2 === 0 ? 0xe0faff : 0x70dcff,
          transparent: true,
          opacity: 0.52,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        ribbonMats.push(rMat);
        tornadoGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.14 + (r % 2) * 0.06, 6, false), rMat));
      }

      // Hạt tuyết tinh thể cuộn xoáy bay từ mặt đất hướng lên trời
      const snowCount = 150;
      const snowArr = new Float32Array(snowCount * 3);
      const snowMeta = [];
      for (let i = 0; i < snowCount; i++) {
        const u = Math.random();
        const a = Math.random() * Math.PI * 2;
        snowMeta.push({ u, a, speed: 0.42 + Math.random() * 0.35 });
        const rad = 1.6 + u * 4.8;
        snowArr[i * 3] = Math.cos(a) * rad;
        snowArr[i * 3 + 1] = u * 12.5;
        snowArr[i * 3 + 2] = Math.sin(a) * rad;
      }
      const snowGeo = new THREE.BufferGeometry();
      snowGeo.setAttribute('position', new THREE.BufferAttribute(snowArr, 3));
      const snowMat = new THREE.PointsMaterial({
        map: this._glowTex,
        color: 0xe6fbff,
        size: 0.62,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      tornadoGroup.add(new THREE.Points(snowGeo, snowMat));

      // Băng Long uyển chuyển cuộn xoáy dần từ mặt đất (y=0.6m) vút lên bầu trời (y=12.6m)!
      const risingIceDragon = new EasternDragon({
        primaryColor: 0xc2f5ff,
        bellyColor: 0xffffff,
        eyeColor: 0x38d9ff,
        hornColor: 0xffffff,
        scale: 1.05,
        segmentCount: 22,
        segSpacing: 0.42,
      });
      const twinIceDragon = new EasternDragon({
        primaryColor: 0x70d8ff,
        bellyColor: 0xe8fbff,
        eyeColor: 0xffffff,
        hornColor: 0xc2f5ff,
        scale: 0.78,
        segmentCount: 16,
        segSpacing: 0.40,
      });
      const extraDragons = new THREE.Group();
      extraDragons.add(risingIceDragon.root, twinIceDragon.root);
      extraDragons.visible = false;
      this.scene.add(extraDragons);

      tornadoGroup.visible = false;
      root.add(tornadoGroup);

      const headPos = new THREE.Vector3();
      const lookPos = new THREE.Vector3();
      let planted = false;
      let pierced = false;
      let spinAngle = 0;

      return this._add({
        obj: root,
        extraObj: extraDragons,
        age: 0,
        duration: totalDur,
        update(dt) {
          const t = this.age;
          const tgt = targetGetter();
          root.position.set(tgt.x, 0, tgt.z);

          // Vòng Tròn Thái Cực Âm Dương xoay mượt mà trên bầu trời suốt thời gian thi triển!
          const yyGrow = Math.min(1, t / 0.45);
          const yyFade = t > totalDur - 0.55 ? Math.max(0, (totalDur - t) / 0.55) : 1;
          yinYangGroup.scale.setScalar(Math.max(0.01, yyGrow * yyFade));
          yinYangDisc.rotation.z += dt * 1.45;
          yinYangOuterRing.rotation.z -= dt * 2.1;
          yinYangOctRing.rotation.z += dt * 0.95;

          if (t < 0.95) {
            // Pha 1 (0 -> 0.95s): 4 đại kiếm đầu rồng trắng phóng từ trên trời cắm xuống chặn 4 hướng!
            const p = Math.min(1, t / 0.8);
            const ease = p * p * p;
            for (let i = 0; i < 4; i++) {
              const sw = swords[i];
              sw.group.position.set(Math.cos(sw.angle) * 4.4, 24 - ease * 19.6, Math.sin(sw.angle) * 4.4);
            }
            if (p >= 1 && !planted) {
              planted = true;
              vfx.spawnShockwave(tgt, 0xb8f2ff, 8.8, 0.52);
              vfx.spawnParticleBurst(tgt, 0xffffff, 38, 10.5, 0.75, 0.62);
              if (callbacks && callbacks.onTrapHit) callbacks.onTrapHit();
            }
          } else if (t < 2.85) {
            // Pha 2 (0.95 -> 2.85s): 4 kiếm xoay cực nhanh + dải lốc băng tinh xảo + Băng Long xoáy dần từ mặt đất hướng lên trời!
            const p = (t - 0.95) / 1.9;
            const spinSpeed = 3.2 + p * 18.0;
            spinAngle += dt * spinSpeed;
            swordOrbitGroup.rotation.y = spinAngle;

            // 4 đại kiếm hơi nghiêng chéo khi xoay để tạo cảm giác khí xoáy mạnh mẽ
            for (let i = 0; i < 4; i++) {
              const sw = swords[i];
              sw.group.position.y = 4.4 + p * 1.8;
              sw.group.rotation.z = Math.sin(p * Math.PI) * 0.22;
            }

            tornadoGroup.visible = true;
            tornadoGroup.rotation.y = spinAngle * 0.72;
            const ribbonOp = 0.25 + Math.sin(p * Math.PI) * 0.45;
            for (let r = 0; r < ribbonMats.length; r++) ribbonMats[r].opacity = ribbonOp;

            // Cập nhật hạt tuyết bay xoáy từ mặt đất hướng lên trời
            const sArr = snowGeo.attributes.position.array;
            for (let i = 0; i < snowCount; i++) {
              const m = snowMeta[i];
              m.u += dt * m.speed;
              if (m.u > 1) m.u -= 1;
              const ang = m.a + m.u * Math.PI * 5.0;
              const rad = 1.5 + Math.pow(m.u, 1.1) * 4.8;
              sArr[i * 3] = Math.cos(ang) * rad;
              sArr[i * 3 + 1] = 0.2 + m.u * 12.6;
              sArr[i * 3 + 2] = Math.sin(ang) * rad;
            }
            snowGeo.attributes.position.needsUpdate = true;

            const liftY = Math.sin(Math.min(1, p * 1.15) * Math.PI * 0.5) * 6.2;
            if (callbacks && callbacks.onTargetLift) callbacks.onTargetLift(liftY);

            // Băng Long chủ lực & song long cuộn xoáy mượt mà từ MẶT ĐẤT (y=0.6) hướng thẳng lên BẦU TRỜI (y=12.6)!
            extraDragons.visible = true;
            const helixTurns = p * Math.PI * 4.6;
            const dR = 2.4 + p * 2.9;
            const dY = 0.65 + p * 11.8;
            const nextA = helixTurns + 0.36;
            const nextR = 2.4 + Math.min(1, p + 0.05) * 2.9;
            const nextY = dY + 0.78;
            headPos.set(tgt.x + Math.cos(helixTurns) * dR, dY, tgt.z + Math.sin(helixTurns) * dR);
            lookPos.set(tgt.x + Math.cos(nextA) * nextR, nextY, tgt.z + Math.sin(nextA) * nextR);
            risingIceDragon.updatePose(headPos, lookPos, 1.0, t, 0.38);

            // Rồng băng phụ đuổi xoáy lệch pha 180 độ từ mặt đất lên
            const p2 = Math.max(0, p - 0.14);
            const h2 = p2 * Math.PI * 4.6 + Math.PI;
            const r2 = 2.1 + p2 * 2.6;
            const y2 = 0.5 + p2 * 10.8;
            headPos.set(tgt.x + Math.cos(h2) * r2, y2, tgt.z + Math.sin(h2) * r2);
            lookPos.set(tgt.x + Math.cos(h2 + 0.36) * (r2 + 0.15), y2 + 0.72, tgt.z + Math.sin(h2 + 0.36) * (r2 + 0.15));
            twinIceDragon.updatePose(headPos, lookPos, 1.0, t, 0.40);
          } else if (t < 3.95) {
            // Pha 3 (2.85 -> 3.95s): 4 đại kiếm + 10 băng kiếm nhỏ định vị theo MẶT CẦU 3D Oxyz đồng loạt đâm xuyên từ mọi phía!
            tornadoGroup.visible = false;
            extraDragons.visible = false;
            swordOrbitGroup.rotation.y = 0;
            smallSwordGroup.visible = true;

            const p = (t - 2.85) / 1.1;
            const aimY = 6.2;
            if (callbacks && callbacks.onTargetLift) callbacks.onTargetLift(aimY);

            // 4 đại kiếm định vị ở 4 góc cầu 3D Oxyz (có cả góc cao lẫn góc thấp) rồi phóng đâm xuyên
            for (let i = 0; i < 4; i++) {
              const sw = swords[i];
              sw.dragonHead.visible = false;
              const cosE = Math.cos(sw.elev3D);
              const sinE = Math.sin(sw.elev3D);
              const dirX = cosE * Math.cos(sw.angle);
              const dirY = sinE;
              const dirZ = cosE * Math.sin(sw.angle);
              if (p < 0.42) {
                const q = p / 0.42;
                const rad = 4.6 + q * 4.4;
                sw.group.position.set(dirX * rad, aimY + dirY * rad, dirZ * rad);
                sw.group.lookAt(tgt.x, aimY, tgt.z);
                sw.group.rotateX(-Math.PI / 2);
              } else {
                const q = Math.min(1, (p - 0.42) / 0.42);
                const ease = q * q;
                const rad = 9.0 * (1 - ease);
                sw.group.position.set(dirX * rad, aimY + dirY * rad, dirZ * rad);
                sw.group.lookAt(tgt.x, aimY, tgt.z);
                sw.group.rotateX(-Math.PI / 2);
              }
            }

            // 10 cây kiếm nhỏ bố trí trên mặt cầu 3D Oxyz phóng đâm xuyên liên hoàn từ mọi phía (trên cao, chéo, ngang, dưới lên)!
            for (let j = 0; j < 10; j++) {
              const sm = smallSwords[j];
              const d3 = sm.dir3D;
              if (p < 0.35) {
                const q = p / 0.35;
                const rad = 10.2;
                sm.group.position.set(d3.x * rad, Math.max(0.8, aimY + d3.y * rad), d3.z * rad);
                sm.group.scale.setScalar(q);
                sm.group.lookAt(tgt.x, aimY, tgt.z);
                sm.group.rotateX(-Math.PI / 2);
              } else {
                const localT = Math.max(0, p - 0.35 - sm.launchDelay);
                const q = Math.min(1, localT / 0.34);
                const ease = q * q;
                const rad = 10.2 * (1 - ease);
                sm.group.scale.setScalar(1);
                sm.group.position.set(d3.x * rad, Math.max(0.6, aimY + d3.y * rad), d3.z * rad);
                sm.group.lookAt(tgt.x, aimY, tgt.z);
                sm.group.rotateX(-Math.PI / 2);
                if (q >= 1 && !sm.hit) {
                  sm.hit = true;
                  sm.group.visible = false;
                  vfx.spawnParticleBurst(new THREE.Vector3(tgt.x, aimY, tgt.z), 0xa8ecff, 10, 8.5, 0.55, 0.38);
                  if (callbacks && callbacks.onSmallSwordHit) callbacks.onSmallSwordHit(j);
                }
              }
            }

            if (p >= 0.84 && !pierced) {
              pierced = true;
              const hitAir = new THREE.Vector3(tgt.x, aimY, tgt.z);
              vfx.spawnShockwave(tgt, 0xb8f2ff, 14.5, 0.68);
              vfx.spawnParticleBurst(hitAir, 0xffffff, 62, 16, 0.88, 0.82);
              vfx.spawnParticleBurst(hitAir, 0x62d9ff, 42, 13, 0.75, 0.72);
              if (callbacks && callbacks.onImpact) callbacks.onImpact();
            }
          } else {
            const fadeP = Math.min(1, (t - 3.95) / (totalDur - 3.95));
            swordOrbitGroup.visible = false;
            smallSwordGroup.visible = false;
            if (callbacks && callbacks.onTargetLift) callbacks.onTargetLift(Math.max(0, 6.2 * (1 - fadeP * 1.3)));
          }

          if (t >= totalDur - 0.05 && callbacks && callbacks.onTargetLift) {
            callbacks.onTargetLift(0);
          }
        },
      });
    }

    /**
     * TANK E: Sóng chấn động tạo Khiên Nham
     */
    spawnGeoShieldCast(pos) {
      this.spawnShockwave(pos, 0xf2c14e, 5.4, 0.48);
      this.spawnParticleBurst(new THREE.Vector3(pos.x, 0.8, pos.z), 0xffd56b, 26, 7.5, 0.55, 0.55);
    }

    /**
     * TANK Q — THIÊN TINH GIÁNG THẾ: Thiên thạch nham thạch rực lửa xé khí quyển rơi hóa đá 2s
     */
    spawnGeoMeteorQ(targetGetter, onImpact) {
      const vfx = this;
      const root = new THREE.Group();
      this.scene.add(root);

      const warnMat = new THREE.MeshBasicMaterial({
        map: this._circleTex,
        color: 0xf2ba49,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const warnCircle = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.6), warnMat);
      warnCircle.rotation.x = -Math.PI / 2;
      warnCircle.position.y = 0.06;
      root.add(warnCircle);

      const meteorGroup = new THREE.Group();
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(2.75, 1),
        new THREE.MeshStandardMaterial({
          color: 0x453118,
          emissive: 0xe68a19,
          emissiveIntensity: 0.68,
          roughness: 0.72,
          flatShading: true,
        })
      );
      const aura = new THREE.Mesh(
        new THREE.DodecahedronGeometry(3.0, 0),
        new THREE.MeshBasicMaterial({
          color: 0xffd252,
          wireframe: true,
          transparent: true,
          opacity: 0.78,
        })
      );
      // Vỏ lửa xé khí quyển phía sau thiên thạch
      const flameCone = new THREE.Mesh(
        new THREE.ConeGeometry(3.4, 11.5, 14, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff7b1f,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      flameCone.position.y = 5.4;
      meteorGroup.add(rock, aura, flameCone);
      meteorGroup.position.set(0, 26, 0);
      root.add(meteorGroup);

      let impacted = false;
      const fallDur = 0.72;
      return this._add({
        obj: root,
        age: 0,
        duration: fallDur + 0.65,
        update(dt) {
          const t = this.age;
          warnCircle.rotation.z += dt * 2.5;
          if (!impacted) {
            const live = targetGetter();
            root.position.set(live.x, 0, live.z);
            const p = Math.min(1, t / fallDur);
            const ease = p * p;
            meteorGroup.position.y = 26 - ease * 24.4;
            rock.rotation.x += dt * 3.5;
            rock.rotation.y += dt * 2.4;
            aura.rotation.y -= dt * 2.2;
            if (p >= 1) {
              impacted = true;
              meteorGroup.visible = false;
              vfx.spawnShockwave(live, 0xf2c14e, 11.8, 0.65);
              vfx.spawnShockwave(live, 0xfff0b3, 7.6, 0.45);
              vfx.spawnParticleBurst(live, 0xf5c34c, 54, 14, 0.88, 0.8);
              if (onImpact) onImpact();
            }
          } else {
            warnMat.opacity = Math.max(0, (1 - (t - fallDur) / 0.65) * 0.78);
          }
        },
      });
    }

    /**
     * BUFF ATK Q: Pháp trận vòng tròn xoay lớn trên mặt đất, tự đổi màu theo hệ DPS
     */
    spawnBuffAtkCircleQ(pos, colorInt, duration) {
      const R = Game.Config.CONSTANTS.BUFF_CIRCLE_RADIUS;
      const group = new THREE.Group();
      group.position.set(pos.x, 0.05, pos.z);

      const mainMat = new THREE.MeshBasicMaterial({
        map: this._circleTex,
        color: colorInt,
        transparent: true,
        opacity: 0.58,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const mainPlane = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), mainMat);
      mainPlane.rotation.x = -Math.PI / 2;

      const innerMat = new THREE.MeshBasicMaterial({
        map: this._circleTex,
        color: colorInt,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const innerPlane = new THREE.Mesh(new THREE.PlaneGeometry(R * 1.25, R * 1.25), innerMat);
      innerPlane.rotation.x = -Math.PI / 2;
      innerPlane.position.y = 0.02;

      const rimMat = new THREE.MeshBasicMaterial({
        color: colorInt,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const rimWall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.95, 32, 1, true), rimMat);
      rimWall.position.y = 0.48;

      group.add(mainPlane, innerPlane, rimWall);
      this.scene.add(group);

      return this._add({
        obj: group,
        age: 0,
        duration: duration || 10.0,
        update(dt) {
          mainPlane.rotation.z += dt * 0.85;
          innerPlane.rotation.z -= dt * 1.45;
          const pulse = 0.82 + Math.sin(this.age * 4) * 0.14;
          const fade = this.age > this.duration - 0.8 ? Math.max(0, (this.duration - this.age) / 0.8) : 1;
          mainMat.opacity = 0.58 * pulse * fade;
          innerMat.opacity = 0.32 * pulse * fade;
          rimMat.opacity = 0.24 * fade;
        },
      });
    }

    /**
     * HEAL E: Ánh sáng xanh ngọc bùng lên bao phủ toàn thân nhân vật rồi tan biến
     */
    spawnHealBurstE(targetGetter) {
      const group = new THREE.Group();
      const sphereMat = new THREE.MeshBasicMaterial({
        color: 0x5effb2,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const shell = new THREE.Mesh(new THREE.SphereGeometry(1.55, 18, 14), sphereMat);
      shell.position.y = 1.15;
      const colMat = new THREE.MeshBasicMaterial({
        color: 0x8dffcf,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const col = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 4.6, 16, 1, true), colMat);
      col.position.y = 2.3;
      group.add(shell, col);
      this.scene.add(group);

      const initPos = targetGetter();
      this.spawnParticleBurst(new THREE.Vector3(initPos.x, 1.0, initPos.z), 0x62ffae, 30, 5.5, 0.55, 0.75);
      this.spawnShockwave(initPos, 0x5effb2, 4.6, 0.55);

      return this._add({
        obj: group,
        age: 0,
        duration: 0.85,
        update() {
          const p = targetGetter();
          group.position.set(p.x, 0, p.z);
          const t = this.age / this.duration;
          shell.scale.setScalar(0.85 + t * 0.9);
          sphereMat.opacity = (1 - t) * 0.65;
          colMat.opacity = (1 - t) * 0.52;
        },
      });
    }

    /**
     * HEAL Q — CỬU THIÊN THÁNH QUANG TRỤ:
     * Tung cuốn sách ma pháp mở xoay giữa không trung + Cột ánh sáng phủ toàn sân + hạt sáng bay lên trời!
     */
    spawnHealPillarQ(castPos, duration) {
      const R = Game.Config.CONSTANTS.ARENA_RADIUS;
      const root = new THREE.Group();
      root.position.set(0, 0, 0);

      const outerWallMat = new THREE.MeshBasicMaterial({
        color: 0x52f2cf,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const outerPillar = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 28, 32, 1, true), outerWallMat);
      outerPillar.position.y = 14;

      const coreWallMat = new THREE.MeshBasicMaterial({
        color: 0xffe08a,
        transparent: true,
        opacity: 0.14,
        side: THREE.FrontSide,
        depthWrite: false,
      });
      const corePillar = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.5, 28, 24, 1, true), coreWallMat);
      corePillar.position.set(castPos.x, 14, castPos.z);

      const floorMat = new THREE.MeshBasicMaterial({
        map: this._circleTex,
        color: 0x62f7d4,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const floorDisk = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), floorMat);
      floorDisk.rotation.x = -Math.PI / 2;
      floorDisk.position.y = 0.06;

      const floatingBook = new THREE.Group();
      floatingBook.position.set(castPos.x, 1.85, castPos.z);
      const pageMat = new THREE.MeshStandardMaterial({
        color: 0xfff8dc,
        emissive: 0x7efce0,
        emissiveIntensity: 0.45,
        roughness: 0.4,
      });
      const coverMat = new THREE.MeshStandardMaterial({
        color: 0xb8862e,
        emissive: 0x3ab592,
        emissiveIntensity: 0.35,
        roughness: 0.35,
        metalness: 0.65,
      });
      const leftWing = new THREE.Group();
      const leftCover = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.92), coverMat);
      leftCover.position.set(-0.34, -0.03, 0);
      const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.045, 0.85), pageMat);
      leftP.position.set(-0.32, 0.01, 0);
      leftWing.add(leftCover, leftP);
      const rightWing = new THREE.Group();
      const rightCover = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.92), coverMat);
      rightCover.position.set(0.34, -0.03, 0);
      const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.045, 0.85), pageMat);
      rightP.position.set(0.32, 0.01, 0);
      rightWing.add(rightCover, rightP);
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.94), coverMat);
      const bookRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.18, 0.045, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0x62ffd0, transparent: true, opacity: 0.78 })
      );
      bookRing.rotation.x = Math.PI / 2;
      floatingBook.add(leftWing, rightWing, spine, bookRing);

      const pCount = 150;
      const pArr = new Float32Array(pCount * 3);
      for (let i = 0; i < pCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const dist = Math.sqrt(Math.random()) * R;
        pArr[i * 3] = Math.cos(a) * dist;
        pArr[i * 3 + 1] = Math.random() * 14;
        pArr[i * 3 + 2] = Math.sin(a) * dist;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
      const pMat = new THREE.PointsMaterial({
        map: this._glowTex,
        color: 0x98ffe2,
        size: 0.65,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const risingParticles = new THREE.Points(pGeo, pMat);

      root.add(outerPillar, corePillar, floorDisk, floatingBook, risingParticles);
      this.scene.add(root);

      return this._add({
        obj: root,
        age: 0,
        duration: duration || 4.0,
        update(dt) {
          const fadeIn = Math.min(1, this.age / 0.35);
          const fadeOut = this.age > this.duration - 0.55 ? Math.max(0, (this.duration - this.age) / 0.55) : 1;
          const alpha = fadeIn * fadeOut;

          outerWallMat.opacity = 0.08 * alpha;
          coreWallMat.opacity = 0.14 * alpha;
          floorMat.opacity = 0.22 * alpha;
          pMat.opacity = 0.86 * alpha;

          floorDisk.rotation.z += dt * 0.45;
          const tossP = Math.min(1, this.age / 0.45);
          const tossEase = 1 - Math.pow(1 - tossP, 3);
          const openAngle = 1.15 - tossEase * 0.95;
          leftWing.rotation.z = openAngle;
          rightWing.rotation.z = -openAngle;
          floatingBook.rotation.y += dt * 3.8;
          floatingBook.position.y = 1.85 + tossEase * 2.55 + Math.sin(this.age * 4) * 0.22 * tossEase;
          floatingBook.scale.setScalar(0.55 + 0.45 * fadeIn * fadeOut);

          const arr = pGeo.attributes.position.array;
          for (let i = 0; i < pCount; i++) {
            arr[i * 3 + 1] += dt * (4.2 + (i % 5) * 0.9);
            if (arr[i * 3 + 1] > 16) arr[i * 3 + 1] = 0.1;
          }
          pGeo.attributes.position.needsUpdate = true;
        },
      });
    }

    /**
     * Cập nhật toàn bộ hiệu ứng 3D và Floating Combat Text mỗi frame
     */
    update(dt, camera) {
      for (let i = this.effects.length - 1; i >= 0; i--) {
        const eff = this.effects[i];
        eff.age += dt;
        if (eff.update) eff.update(dt);
        if (eff.age >= eff.duration) {
          this._disposeObject(eff.obj);
          if (eff.extraObj) this._disposeObject(eff.extraObj);
          this.effects.splice(i, 1);
        }
      }

      if (camera && this.floatingLayer) {
        const width = global.innerWidth;
        const height = global.innerHeight;
        for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
          const ft = this.floatingTexts[i];
          ft.age += dt;
          if (ft.age >= ft.duration) {
            if (ft.el.parentNode) ft.el.parentNode.removeChild(ft.el);
            this.floatingTexts.splice(i, 1);
            continue;
          }
          ft.worldPos.y += ft.riseSpeed * dt * (1 - ft.age / ft.duration * 0.45);
          this._projVec.copy(ft.worldPos).project(camera);
          if (this._projVec.z > 1) {
            ft.el.style.opacity = '0';
            continue;
          }
          const sx = (this._projVec.x * 0.5 + 0.5) * width;
          const sy = (-this._projVec.y * 0.5 + 0.5) * height;
          const fade = ft.age > ft.duration * 0.65
            ? Math.max(0, 1 - (ft.age - ft.duration * 0.65) / (ft.duration * 0.35))
            : 1;
          const pop = ft.age < 0.12 ? 0.75 + (ft.age / 0.12) * 0.35 : 1.0;
          ft.el.style.left = sx.toFixed(1) + 'px';
          ft.el.style.top = sy.toFixed(1) + 'px';
          ft.el.style.opacity = fade.toFixed(2);
          ft.el.style.transform = `translate(-50%, -50%) scale(${pop.toFixed(2)})`;
        }
      }
    }

    // =====================================================================
    // ĐÁNH THƯỜNG RIÊNG TỪNG HỆ DPS
    // =====================================================================

    /** Điểm vào duy nhất cho đòn đánh thường của 5 hệ DPS */
    spawnDpsBasicAttack(elemId, comboIdx, startPos, targetGetter, onHit, rig) {
      const start = startPos.clone();
      if (elemId === 'fire') return this._spawnFireFlameBolt(start, targetGetter, onHit, comboIdx);
      if (elemId === 'lightning' && this._spawnLightningRift) return this._spawnLightningRift(start, targetGetter, onHit, comboIdx);
      if (elemId === 'wood' && this._spawnWoodBeast) return this._spawnWoodBeast(start, targetGetter, onHit, comboIdx);
      if (elemId === 'water' && this._spawnWaterDragonHead) return this._spawnWaterDragonHead(start, targetGetter, onHit, comboIdx);
      if (elemId === 'ice' && this._spawnIceShardCluster) return this._spawnIceShardCluster(start, targetGetter, onHit, comboIdx);
      const e = Game.Config.ELEMENTS[elemId];
      const yaw = rig ? rig.root.rotation.y : 0;
      this.spawnSlashArc(start, yaw, e.colorInt, e.secondaryInt, 1, comboIdx);
      if (onHit) onHit();
      return null;
    }

    /**
     * Hệ hạt lưỡi lửa/sương nhiễu trong không gian thế giới cho đạn đòn đánh (dùng shader của models.js).
     * mode 0: lửa thật (cộng sáng) · 1: sương mềm · 2: lửa màu nguyên tố (coreHex → edgeHex)
     */
    _createTrail(elemId, count, opts) {
      const sys = Game.Models.createFlameSystem(Game.Config.ELEMENTS[elemId], count, opts);
      const st = [];
      for (let i = 0; i < count; i++) st.push({ life: 1, max: 1, size: 0, vel: new THREE.Vector3() });
      return { sys, st, next: 0, acc: 0, time: 0 };
    }

    _emitTrail(tr, n, pos, jitter, velFn, life, size) {
      const s = tr.sys;
      for (let k = 0; k < n; k++) {
        const i = tr.next;
        tr.next = (tr.next + 1) % s.count;
        const p = tr.st[i];
        p.life = 0;
        p.max = life[0] + Math.random() * (life[1] - life[0]);
        p.size = size[0] + Math.random() * (size[1] - size[0]);
        s.positions[i * 3] = pos.x + (Math.random() - 0.5) * jitter;
        s.positions[i * 3 + 1] = pos.y + (Math.random() - 0.5) * jitter;
        s.positions[i * 3 + 2] = pos.z + (Math.random() - 0.5) * jitter;
        velFn(p.vel, k);
      }
    }

    _tickTrail(tr, dt, alphaPeak, drag) {
      const s = tr.sys;
      tr.time += dt;
      s.mat.uniforms.uTime.value = tr.time;
      const damp = drag ? Math.exp(-drag * dt) : 1;
      for (let i = 0; i < s.count; i++) {
        const p = tr.st[i];
        p.life += dt;
        const u = p.life / p.max;
        if (u >= 1) { s.alphas[i] = 0; continue; }
        p.vel.multiplyScalar(damp);
        s.positions[i * 3] += p.vel.x * dt;
        s.positions[i * 3 + 1] += p.vel.y * dt;
        s.positions[i * 3 + 2] += p.vel.z * dt;
        s.sizes[i] = p.size * (0.45 + Math.min(1, u * 4) * 0.75);
        s.alphas[i] = alphaPeak * Math.min(1, u * 7) * (1 - u * u);
      }
      s.geo.attributes.position.needsUpdate = true;
      s.geo.attributes.aSize.needsUpdate = true;
      s.geo.attributes.aAlpha.needsUpdate = true;
    }

    /** HỎA: 1 ngọn lửa 3D (lõi trắng nóng + đầu lửa liếm + đuôi lửa cuộn) lao thẳng về phía trước */
    _spawnFireFlameBolt(start, targetGetter, onHit, comboIdx) {
      const root = new THREE.Group();
      this.scene.add(root);
      const trail = this._createTrail('fire', 220, { additive: true, mode: 0 });
      root.add(trail.sys.points);

      const head = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.15, 20, 14),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.7, 0.6) })
      );
      core.scale.set(1, 1, 1.6);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this._glowTex, color: 0xff6a1a, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      glow.scale.set(2.2, 2.2, 1);
      head.add(core, glow);
      head.position.copy(start);
      root.add(head);

      const tgt0 = targetGetter().clone();
      const dist = Math.max(1.5, start.distanceTo(tgt0));
      const flight = THREE.MathUtils.clamp(dist / 19, 0.16, 0.6);
      const dir = new THREE.Vector3();
      const prev = start.clone();
      const scale = comboIdx % 3 === 2 ? 1.35 : 1;
      let hit = false;
      const vfx = this;
      const tmp = new THREE.Vector3();

      return this._add({
        obj: root,
        age: 0,
        duration: flight + 0.7,
        update(dt) {
          const t = Math.min(1, this.age / flight);
          if (!hit) {
            const tgt = targetGetter();
            const e = t * t * (3 - 2 * t) * 0.35 + t * 0.65; // tăng tốc nhẹ khi rời lưỡi kiếm
            prev.copy(head.position);
            head.position.lerpVectors(start, tgt, e);
            head.position.y += Math.sin(t * Math.PI) * 0.25;
            dir.subVectors(head.position, prev);
            const sp = dir.length() / Math.max(dt, 1e-4);
            if (dir.lengthSq() > 1e-8) { dir.normalize(); head.lookAt(tmp.copy(head.position).add(dir)); }
            core.scale.setScalar(scale * (1 + Math.sin(this.age * 60) * 0.08)).z *= 1.6;
            // đuôi lửa: hạt sinh liên tục, trôi ngược hướng bay rồi bốc lên
            trail.acc += dt * 480;
            const n = Math.floor(trail.acc);
            trail.acc -= n;
            vfx._emitTrail(trail, n, head.position, 0.16 * scale, (v) => v.set(
              -dir.x * sp * 0.12 + (Math.random() - 0.5) * 1.1,
              -dir.y * sp * 0.12 + 0.9 + Math.random() * 1.1,
              -dir.z * sp * 0.12 + (Math.random() - 0.5) * 1.1
            ), [0.18, 0.42], [0.5 * scale, 0.95 * scale]);
            if (t >= 1) {
              hit = true;
              head.visible = false;
              // bùng nổ: lưỡi lửa toả tròn + tàn lửa + vòng sóng nhiệt
              vfx._emitTrail(trail, 46, head.position, 0.3, (v) => {
                const a = Math.random() * Math.PI * 2;
                const s = 1.6 + Math.random() * 2.4;
                v.set(Math.cos(a) * s, 1.2 + Math.random() * 2.2, Math.sin(a) * s);
              }, [0.3, 0.6], [0.5 * scale, 0.95 * scale]);
              vfx.spawnParticleBurst(head.position, 0xff7a24, 22, 5.5, 0.22, 0.55);
              vfx.spawnShockwave(head.position, 0xff5a1f, 1.6 * scale, 0.35);
              if (onHit) onHit();
            }
          }
          vfx._tickTrail(trail, dt, 0.7, 1.6);
        },
      });
    }

    /**
     * LÔI: khe nứt không gian hình thoi mở ra ngay tại địch — viền nham nhở gai nhọn phát sáng tím-xanh,
     * lõi hư không đen sâu, mảnh vỡ không gian văng ra, hồ quang nhảy giữa hai mép rồi khép lại.
     */
    _spawnLightningRift(start, targetGetter, onHit, comboIdx) {
      const root = new THREE.Group();
      this.scene.add(root);
      const center = targetGetter().clone();
      // xé không gian ngay trước mặt địch (phía người ra chiêu) để thấy rõ lõi hư không
      const toCaster = new THREE.Vector3(start.x - center.x, 0, start.z - center.z);
      if (toCaster.lengthSq() > 1e-4) center.addScaledVector(toCaster.normalize(), 0.9);
      const rift = new THREE.Group();
      rift.position.copy(center);
      rift.lookAt(start.x, center.y, start.z);
      rift.rotateZ([0.0, 0.55, -0.55, 0.0][comboIdx % 4]);
      root.add(rift);

      const H = comboIdx % 4 === 3 ? 1.75 : 1.45;
      const W = H * 0.5;
      const corners = [[0, H], [W, 0], [0, -H], [-W, 0]];
      const pts = [];
      for (let c = 0; c < 4; c++) {
        const A = corners[c];
        const B = corners[(c + 1) % 4];
        const dx = B[0] - A[0];
        const dy = B[1] - A[1];
        const len = Math.hypot(dx, dy);
        const nx = -dy / len;
        const ny = dx / len;
        for (let k = 0; k < 9; k++) {
          const t = k / 9;
          let off = k === 0 ? 0.05 : (k % 2 ? -1 : 1) * (0.025 + Math.random() * 0.06);
          if (k === 3 || k === 6) off += 0.1 + Math.random() * 0.14; // gai nhọn chĩa ra
          pts.push(new THREE.Vector2(A[0] + dx * t + nx * off, A[1] + dy * t + ny * off));
        }
      }
      const shape = new THREE.Shape(pts);
      const voidMat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uW: { value: W }, uH: { value: H } },
        vertexShader: `
          varying vec2 vP;
          void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: `
          uniform float uTime; uniform float uW; uniform float uH;
          varying vec2 vP;
          void main() {
            float d = abs(vP.x) / uW + abs(vP.y) / uH;
            float a = atan(vP.y, vP.x);
            float swirl = sin(a * 5.0 + d * 14.0 - uTime * 9.0) * 0.5 + 0.5;
            vec3 voidCol = vec3(0.004, 0.0, 0.012) + vec3(0.07, 0.015, 0.18) * swirl * smoothstep(0.45, 0.9, d);
            vec3 col = mix(voidCol, vec3(0.5, 0.15, 1.2), smoothstep(0.88, 1.0, d));
            col += vec3(0.3, 1.0, 1.4) * smoothstep(0.93, 1.05, d);
            float stars = step(0.985, fract(sin(dot(floor(vP * 40.0), vec2(12.9898, 78.233))) * 43758.5453));
            col += stars * (1.0 - d) * vec3(0.8, 0.7, 1.4);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        side: THREE.DoubleSide,
      });
      const core = new THREE.Mesh(new THREE.ShapeGeometry(shape), voidMat);
      const glow = new THREE.Mesh(
        new THREE.ShapeGeometry(shape),
        new THREE.MeshBasicMaterial({ color: 0x6a2cff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
      );
      glow.scale.set(1.22, 1.12, 1);
      glow.position.z = -0.02;
      const edgePath = new THREE.CurvePath();
      for (let k = 0; k < pts.length; k++) {
        const p0 = pts[k];
        const p1 = pts[(k + 1) % pts.length];
        edgePath.add(new THREE.LineCurve3(new THREE.Vector3(p0.x, p0.y, 0.01), new THREE.Vector3(p1.x, p1.y, 0.01)));
      }
      const edgeCore = new THREE.Mesh(
        new THREE.TubeGeometry(edgePath, pts.length * 2, 0.014, 4, true),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 1.5, 1.9) })
      );
      const edgeHalo = new THREE.Mesh(
        new THREE.TubeGeometry(edgePath, pts.length * 2, 0.045, 5, true),
        new THREE.MeshBasicMaterial({ color: 0x9a5cff, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this._glowTex, color: 0xc9a8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      flash.scale.set(3.2, 3.2, 1);
      flash.position.z = -0.12; // sau mặt hư không → chỉ hắt sáng viền, lõi vẫn đen sâu
      rift.add(glow, core, edgeCore, edgeHalo, flash);
      rift.scale.set(0.05, 0.01, 1);

      // mảnh vỡ không gian: thuỷ tinh đen ánh tím văng ra từ mép
      const shardMat = new THREE.MeshStandardMaterial({ color: 0x1a0838, emissive: 0x7a3cff, emissiveIntensity: 1.4, metalness: 0.8, roughness: 0.2 });
      const shards = [];
      for (let i = 0; i < 12; i++) {
        const p = pts[Math.floor(Math.random() * pts.length)];
        const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), shardMat);
        m.scale.set(0.35, 1.6 + Math.random(), 0.18);
        m.position.set(p.x, p.y, 0);
        m.visible = false;
        const out = new THREE.Vector3(p.x, p.y, (Math.random() - 0.5) * 0.6).normalize().multiplyScalar(2.2 + Math.random() * 2.5);
        shards.push({ m, vel: out, spin: new THREE.Vector3(Math.random() * 12, Math.random() * 12, Math.random() * 12) });
        rift.add(m);
      }
      const arcs = new THREE.Group();
      rift.add(arcs);
      const clearArcs = () => {
        while (arcs.children.length) {
          const g = arcs.children[0];
          arcs.remove(g);
          g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        }
      };
      // tia dẫn từ lòng bàn tay sét tới khe nứt
      const leash = createThickLightningBolt(start, center, 0x9b6bff, 0.03, 0.45, 9, true);
      root.add(leash);

      const vfx = this;
      let hit = false;
      let arcTimer = 0;
      const tOpen = 0.12, tHold = 0.42, tEnd = 0.58;
      return this._add({
        obj: root,
        age: 0,
        duration: tEnd + 0.05,
        update(dt) {
          const t = this.age;
          voidMat.uniforms.uTime.value = t;
          leash.visible = t < 0.1;
          let sx, sy;
          if (t < tOpen) {
            const u = t / tOpen;
            sy = easeOutBackLocal(u);
            sx = 0.15 + 0.85 * Math.sqrt(u);
            flash.material.opacity = u * 0.45;
          } else if (t < tHold) {
            const j = 1 + (Math.random() - 0.5) * 0.06;
            sx = j; sy = 1;
            flash.material.opacity = Math.max(0, 0.45 - (t - tOpen) * 3) + 0.08;
            if (!hit) {
              hit = true;
              shards.forEach((s) => { s.m.visible = true; });
              if (onHit) onHit();
            }
            arcTimer -= dt;
            if (arcTimer <= 0) {
              arcTimer = 0.05;
              clearArcs();
              for (let a = 0; a < 2; a++) {
                const p0 = pts[Math.floor(Math.random() * pts.length)];
                const p1 = pts[Math.floor(Math.random() * pts.length)];
                arcs.add(createThickLightningBolt(new THREE.Vector3(p0.x, p0.y, 0.03), new THREE.Vector3(p1.x * 0.4, p1.y * 0.4, 0.05), 0x7fe6ff, 0.008, 0.22, 7, false));
              }
            }
          } else {
            const u = Math.min(1, (t - tHold) / (tEnd - tHold));
            sx = 1 - u * u * (3 - 2 * u);
            sy = 1 + u * 0.15;
            flash.material.opacity = Math.sin(u * Math.PI) * 0.6;
            if (u > 0.5) clearArcs();
          }
          rift.scale.set(Math.max(0.001, sx), Math.max(0.001, sy), 1);
          if (hit) {
            shards.forEach((s) => {
              s.m.position.addScaledVector(s.vel, dt);
              s.vel.multiplyScalar(Math.exp(-2.5 * dt));
              s.m.rotation.x += s.spin.x * dt;
              s.m.rotation.y += s.spin.y * dt;
              s.m.rotation.z += s.spin.z * dt;
            });
            shardMat.opacity = 1;
          }
        },
      });
    }

    // ---------------------------------------------------------------------
    // MỘC: 3 linh thú hoá từ cây theo combo (Rồng cây → Hổ cây → Cá cây)
    // ---------------------------------------------------------------------
    _woodMats() {
      const bark = Game.Models.createBarkTexture();
      return {
        bark: new THREE.MeshStandardMaterial({ color: 0x9a7650, map: bark, bumpMap: bark, bumpScale: 2.0, roughness: 0.88 }),
        darkBark: new THREE.MeshStandardMaterial({ color: 0x5a3f26, map: bark, bumpMap: bark, bumpScale: 2.0, roughness: 0.92 }),
        moss: new THREE.MeshStandardMaterial({ color: 0x3f8f3a, emissive: 0x2fd36a, emissiveIntensity: 0.55, roughness: 0.6 }),
        antler: new THREE.MeshStandardMaterial({ color: 0xd9c7a0, roughness: 0.5 }),
        eye: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 2.6, 1.2) }),
        leaf: new THREE.MeshStandardMaterial({ color: 0x58c24a, emissive: 0x1f8a35, emissiveIntensity: 0.5, roughness: 0.5, side: THREE.DoubleSide }),
        fin: new THREE.MeshStandardMaterial({ color: 0x7be38a, emissive: 0x2fbf6a, emissiveIntensity: 0.45, roughness: 0.35, transparent: true, opacity: 0.78, side: THREE.DoubleSide }),
      };
    }

    _leafGeo() {
      if (!this.__leafGeo) {
        const sh = new THREE.Shape();
        sh.moveTo(0, -0.06);
        sh.quadraticCurveTo(0.045, -0.005, 0, 0.075);
        sh.quadraticCurveTo(-0.045, -0.005, 0, -0.06);
        this.__leafGeo = new THREE.ShapeGeometry(sh, 8);
        this.__leafGeo.userData._shared = true;
      }
      return this.__leafGeo;
    }

    /** Linh khí lá vỡ tung khi linh thú cây va chạm */
    _woodImpact(trail, pos, scale) {
      this._emitTrail(trail, 40, pos, 0.4, (v) => {
        const a = Math.random() * Math.PI * 2;
        const s = 1.2 + Math.random() * 2.4;
        v.set(Math.cos(a) * s, 0.6 + Math.random() * 2.2, Math.sin(a) * s);
      }, [0.35, 0.7], [0.3 * scale, 0.6 * scale]);
      this.spawnParticleBurst(pos, 0x7dff8a, 26, 5, 0.2, 0.6);
      this.spawnShockwave(pos, 0x45e889, 1.7 * scale, 0.4);
    }

    _spawnWoodBeast(start, targetGetter, onHit, comboIdx) {
      const kind = comboIdx % 3;
      if (kind === 0) return this._spawnWoodDragon(start, targetGetter, onHit);
      if (kind === 1) return this._spawnWoodTiger(start, targetGetter, onHit);
      return this._spawnWoodFish(start, targetGetter, onHit);
    }

    /** Lượt 1 – Rồng cây: thân nhiều đốt gỗ phủ rêu, sừng gạc, lá mọc dọc sống lưng, uốn lượn theo đường cong */
    _spawnWoodDragon(start, targetGetter, onHit) {
      const M = this._woodMats();
      const root = new THREE.Group();
      this.scene.add(root);
      const PRIMARY = 0x6b4a2b, BELLY = 0x3f8f3a, HORN = 0xd9c7a0;
      const dragon = new EasternDragon({
        primaryColor: PRIMARY, bellyColor: BELLY, hornColor: HORN, eyeColor: 0x9dff6e,
        scale: 0.42, segmentCount: 16, segSpacing: 0.46,
      });
      // đổi chất liệu phát sáng mặc định → gỗ thật (vỏ cây / rêu / gạc)
      dragon.root.traverse((o) => {
        if (!o.isMesh || !o.material || !o.material.isMeshStandardMaterial) return;
        const hex = o.material.color.getHex();
        const old = o.material;
        o.material = hex === BELLY ? M.moss : hex === HORN ? M.antler : hex === PRIMARY ? M.bark : M.darkBark;
        old.dispose();
      });
      const leafGeo = this._leafGeo();
      dragon.segments.forEach((seg, i) => {
        if (i % 2) return;
        const lf = new THREE.Mesh(leafGeo, M.leaf);
        lf.position.set(0, 0.32, 0);
        lf.rotation.set(-0.5, 0, 0);
        lf.scale.setScalar(2.4 - i * 0.08);
        seg.add(lf);
      });
      root.add(dragon.root);
      const trail = this._createTrail('wood', 90, { mode: 2, coreHex: 0x2f8f3a, edgeHex: 0xb8ff8a });
      root.add(trail.sys.points);

      const tgt0 = targetGetter().clone();
      const fwd = new THREE.Vector3().subVectors(tgt0, start).setY(0);
      const dist = Math.max(2, fwd.length());
      fwd.normalize();
      const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
      const flight = THREE.MathUtils.clamp(dist / 11, 0.45, 0.85);
      const head = new THREE.Vector3();
      const prevHead = start.clone();
      const look = new THREE.Vector3();
      const vfx = this;
      let hit = false;
      return this._add({
        obj: root,
        age: 0,
        duration: flight + 0.55,
        update(dt) {
          const t = Math.min(1, this.age / flight);
          const tgt = targetGetter();
          const e = t * t * (3 - 2 * t);
          head.lerpVectors(start, tgt, e)
            .addScaledVector(side, Math.sin(t * Math.PI * 2) * 0.9 * (1 - t))
            .add(new THREE.Vector3(0, Math.sin(t * Math.PI) * 1.1, 0));
          if (hit) head.addScaledVector(fwd, (this.age - flight) * 4);
          look.subVectors(head, prevHead);
          if (look.lengthSq() < 1e-6) look.copy(fwd);
          look.normalize().multiplyScalar(2).add(head);
          prevHead.copy(head);
          const fadeK = hit ? Math.max(0.001, 1 - (this.age - flight) / 0.45) : Math.min(1, this.age / 0.12);
          dragon.updatePose(head, look, fadeK, this.age, 0.5);
          trail.acc += dt * 160;
          const n = Math.floor(trail.acc);
          trail.acc -= n;
          if (!hit) vfx._emitTrail(trail, n, dragon._spinePoints[Math.floor(Math.random() * dragon._spinePoints.length)], 0.2,
            (v) => v.set((Math.random() - 0.5) * 0.6, 0.4 + Math.random() * 0.6, (Math.random() - 0.5) * 0.6), [0.3, 0.6], [0.18, 0.34]);
          if (!hit && t >= 1) {
            hit = true;
            vfx._woodImpact(trail, tgt, 1);
            if (onHit) onHit();
          }
          vfx._tickTrail(trail, dt, 0.75, 1.2);
        },
      });
    }

    _buildWoodTiger(M) {
      const T = new THREE.Group();
      const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); return m; };
      const body = mesh(new THREE.CapsuleGeometry(0.2, 0.56, 8, 20), M.bark, 0, 0.62, -0.02);
      body.rotation.x = Math.PI / 2;
      const chest = mesh(new THREE.SphereGeometry(0.25, 22, 16), M.bark, 0, 0.66, 0.3);
      chest.scale.set(0.95, 1.05, 1);
      const haunch = mesh(new THREE.SphereGeometry(0.23, 22, 16), M.bark, 0, 0.64, -0.33);
      T.add(body, chest, haunch);
      // sọc hổ = dây leo rêu phát sáng ôm nửa trên thân
      for (let k = 0; k < 6; k++) {
        const ring = mesh(new THREE.TorusGeometry(0.212 + Math.sin(k * 1.3) * 0.01, 0.014, 6, 20, Math.PI), M.moss, 0, 0.62, -0.32 + k * 0.13);
        ring.rotation.z = (k % 2 ? 0.25 : -0.2);
        T.add(ring);
      }
      const head = new THREE.Group();
      head.position.set(0, 0.8, 0.56);
      const skull = mesh(new THREE.SphereGeometry(0.16, 22, 16), M.bark);
      skull.scale.set(1.08, 0.92, 1.05);
      const muzzle = mesh(new THREE.SphereGeometry(0.1, 18, 12), M.antler, 0, -0.045, 0.15);
      muzzle.scale.set(1.05, 0.72, 1.2);
      const nose = mesh(new THREE.SphereGeometry(0.032, 12, 8), M.darkBark, 0, -0.01, 0.265);
      const brow = mesh(new THREE.CapsuleGeometry(0.03, 0.16, 4, 10), M.darkBark, 0, 0.07, 0.1);
      brow.rotation.z = Math.PI / 2;
      head.add(skull, muzzle, nose, brow);
      [-1, 1].forEach((s) => {
        const ear = mesh(new THREE.ConeGeometry(0.052, 0.11, 10), M.darkBark, s * 0.1, 0.13, -0.03);
        ear.rotation.z = -s * 0.35;
        const eye = mesh(new THREE.SphereGeometry(0.024, 12, 8), M.eye, s * 0.068, 0.035, 0.135);
        const fang = mesh(new THREE.ConeGeometry(0.013, 0.07, 8), M.antler, s * 0.042, -0.1, 0.21);
        fang.rotation.x = Math.PI;
        head.add(ear, eye, fang);
      });
      const jaw = new THREE.Group();
      jaw.position.set(0, -0.08, 0.06);
      const jawMesh = mesh(new THREE.SphereGeometry(0.08, 16, 10), M.bark, 0, -0.02, 0.09);
      jawMesh.scale.set(1, 0.42, 1.4);
      jaw.add(jawMesh);
      [-1, 1].forEach((s) => jaw.add(mesh(new THREE.ConeGeometry(0.01, 0.05, 6), M.antler, s * 0.035, 0.02, 0.17)));
      head.add(jaw);
      // bờm lá quanh cổ
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        const lf = mesh(this._leafGeo(), M.leaf, Math.cos(a) * 0.17, Math.sin(a) * 0.15 - 0.02, -0.1);
        lf.rotation.z = a - Math.PI / 2;
        lf.rotation.x = -0.6;
        lf.scale.setScalar(1.7);
        head.add(lf);
      }
      T.add(head);
      const legs = [];
      [[1, true], [-1, true], [1, false], [-1, false]].forEach(([s, front]) => {
        const hip = new THREE.Group();
        hip.position.set(s * 0.14, 0.58, front ? 0.32 : -0.33);
        const upper = mesh(new THREE.CapsuleGeometry(front ? 0.062 : 0.072, 0.2, 6, 12), M.bark, 0, -0.14, 0);
        const knee = new THREE.Group();
        knee.position.y = -0.28;
        const lower = mesh(new THREE.CapsuleGeometry(0.046, 0.18, 6, 12), M.darkBark, 0, -0.12, 0);
        const paw = mesh(new THREE.SphereGeometry(0.06, 14, 10), M.bark, 0, -0.26, 0.03);
        paw.scale.set(1, 0.6, 1.3);
        knee.add(lower, paw);
        for (let c = -1; c <= 1; c++) {
          const cl = mesh(new THREE.ConeGeometry(0.009, 0.04, 6), M.antler, c * 0.025, -0.28, 0.1);
          cl.rotation.x = Math.PI / 2 + 0.6;
          knee.add(cl);
        }
        hip.add(upper, knee);
        T.add(hip);
        legs.push({ hip, knee, front, s });
      });
      const tailPts = [new THREE.Vector3(0, 0.68, -0.5), new THREE.Vector3(0, 0.74, -0.78), new THREE.Vector3(0, 0.92, -0.98), new THREE.Vector3(0, 1.08, -0.98)];
      const tail = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tailPts), 24, 0.032, 8, false),
        M.bark
      );
      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, 0.68, -0.5);
      tail.position.set(0, -0.68, 0.5);
      tailPivot.add(tail);
      T.add(tailPivot);
      return { root: T, legs, head, jaw, body: [body, chest, haunch], tailPivot };
    }

    /** Lượt 2 – Hổ cây: phi nước đại 4 chân nhịp nhàng rồi bật nhảy vồ, há hàm nanh */
    _spawnWoodTiger(start, targetGetter, onHit) {
      const M = this._woodMats();
      const root = new THREE.Group();
      this.scene.add(root);
      const tiger = this._buildWoodTiger(M);
      root.add(tiger.root);
      const trail = this._createTrail('wood', 80, { mode: 2, coreHex: 0x2f8f3a, edgeHex: 0xb8ff8a });
      root.add(trail.sys.points);

      const tgt0 = targetGetter().clone();
      const fwd = new THREE.Vector3(tgt0.x - start.x, 0, tgt0.z - start.z);
      const dist = Math.max(2, fwd.length());
      fwd.normalize();
      const S = new THREE.Vector3(start.x, 0, start.z).addScaledVector(fwd, 0.4);
      const runEnd = 0.58;
      const dur = THREE.MathUtils.clamp(dist / 8, 0.55, 0.95);
      const vfx = this;
      let hit = false;
      const tmp = new THREE.Vector3();
      tiger.root.lookAt(tmp.copy(S).add(fwd));
      tiger.root.position.copy(S);
      return this._add({
        obj: root,
        age: 0,
        duration: dur + 0.45,
        update(dt) {
          const t = Math.min(1, this.age / dur);
          const tgt = targetGetter();
          const G = tmp.set(tgt.x, 0, tgt.z).addScaledVector(fwd, -0.5);
          const P1 = S.clone().lerp(G, 0.6);
          const phase = this.age * Math.PI * 2 * 3.4;
          let pitch = 0;
          if (t < runEnd) {
            const u = t / runEnd;
            tiger.root.position.lerpVectors(S, P1, u);
            tiger.root.position.y = Math.abs(Math.sin(phase)) * 0.07;
            pitch = Math.sin(phase) * 0.09;
            tiger.legs.forEach((L) => {
              const off = (L.front ? 0 : Math.PI) + (L.s > 0 ? 0 : 0.35);
              L.hip.rotation.x = Math.sin(phase + off) * 0.8;
              const bend = Math.sin(phase + off - 1.2) * 0.5 + 0.5;
              L.knee.rotation.x = (L.front ? 1 : -1) * bend * 0.95;
            });
            tiger.jaw.rotation.x = 0.08;
          } else {
            // vồ: bật cao, 2 chân trước vươn tới, 2 chân sau duỗi đạp, há miệng
            const u = (t - runEnd) / (1 - runEnd);
            tiger.root.position.lerpVectors(P1, G, u);
            tiger.root.position.y = Math.sin(u * Math.PI) * 0.85 + u * Math.max(0, tgt.y - 0.75);
            pitch = -0.35 + u * 0.5;
            const k = 1 - Math.exp(-20 * dt);
            tiger.legs.forEach((L) => {
              L.hip.rotation.x += ((L.front ? -1.25 : 0.95) - L.hip.rotation.x) * k;
              L.knee.rotation.x += ((L.front ? 0.25 : -0.2) - L.knee.rotation.x) * k;
            });
            tiger.jaw.rotation.x += (0.55 - tiger.jaw.rotation.x) * k;
          }
          tiger.root.rotation.x = pitch;
          tiger.tailPivot.rotation.y = Math.sin(this.age * 9) * 0.35;
          tiger.tailPivot.rotation.x = -0.2 + Math.sin(this.age * 6) * 0.15;
          if (!hit && t < 1) {
            trail.acc += dt * 70;
            const n = Math.floor(trail.acc);
            trail.acc -= n;
            vfx._emitTrail(trail, n, tiger.root.position.clone().setY(tiger.root.position.y + 0.6), 0.5,
              (v) => v.set((Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.5, (Math.random() - 0.5) * 0.4), [0.3, 0.55], [0.18, 0.32]);
          }
          if (!hit && t >= 1) {
            hit = true;
            vfx._woodImpact(trail, tgt, 1);
            if (onHit) onHit();
          }
          if (hit) tiger.root.scale.setScalar(Math.max(0.001, 1 - (this.age - dur) / 0.3));
          vfx._tickTrail(trail, dt, 0.75, 1.2);
        },
      });
    }

    _buildWoodFish(M) {
      const F = new THREE.Group();
      const uTime = { value: 0 };
      const prof = [[0.0, -0.55], [0.045, -0.5], [0.075, -0.4], [0.13, -0.22], [0.17, -0.02], [0.17, 0.16], [0.135, 0.31], [0.075, 0.42], [0.0, 0.47]]
        .map(([x, y]) => new THREE.Vector2(x, y));
      const bodyGeo = new THREE.LatheGeometry(prof, 32);
      bodyGeo.rotateX(Math.PI / 2);
      bodyGeo.scale(0.72, 1, 1);
      // thân cá uốn sóng bơi (vertex shader): biên độ tăng dần về phía đuôi
      const bend = (mat) => {
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.uTime = uTime;
          sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\n  float bw = smoothstep(0.3, -0.6, position.z);\n  transformed.x += sin(position.z * 5.5 - uTime * 13.0) * 0.08 * bw;'
          );
        };
        return mat;
      };
      const bodyMat = bend(M.bark.clone());
      bodyMat.color.setHex(0xb08c5c);
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      F.add(body);
      // vảy lá ép dọc hai bên nửa thân trước
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 4; c++) {
          [-1, 1].forEach((s) => {
            const z = 0.22 - c * 0.12;
            const y = -0.05 + r * 0.07;
            const lf = new THREE.Mesh(this._leafGeo(), M.leaf);
            lf.position.set(s * (0.118 - Math.abs(y) * 0.25), y, z);
            lf.rotation.set(0, s * Math.PI / 2, Math.PI / 2);
            lf.scale.setScalar(0.75);
            F.add(lf);
          });
        }
      }
      [-1, 1].forEach((s) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 8), M.eye);
        eye.position.set(s * 0.085, 0.05, 0.32);
        F.add(eye);
      });
      // vây cong mềm (spline qua các điểm) + gân vây toả từ gốc
      const shape = (pts, rays) => {
        const sh = new THREE.Shape();
        sh.moveTo(pts[0][0], pts[0][1]);
        sh.splineThru(pts.slice(1).map(([x, y]) => new THREE.Vector2(x, y)));
        const g = new THREE.ShapeGeometry(sh, 24);
        if (rays) {
          const ray = new THREE.Group();
          const rayMat = new THREE.MeshBasicMaterial({ color: 0xd8ffc0, transparent: true, opacity: 0.7 });
          rays.forEach(([x, y]) => {
            const len = Math.hypot(x - rays.base[0], y - rays.base[1]);
            const r = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.004, len, 4), rayMat);
            r.position.set((x + rays.base[0]) / 2, (y + rays.base[1]) / 2, 0.002);
            r.rotation.z = Math.atan2(y - rays.base[1], x - rays.base[0]) - Math.PI / 2;
            ray.add(r);
          });
          g.userData.rays = ray;
        }
        return g;
      };
      const withRays = (geo, mat) => {
        const m = new THREE.Mesh(geo, mat);
        if (geo.userData.rays) m.add(geo.userData.rays);
        return m;
      };
      // vây lưng (mặt phẳng YZ)
      const dRays = [[0.08, 0.3], [-0.02, 0.34], [-0.12, 0.3], [-0.2, 0.22]]; dRays.base = [0, 0.13];
      const dorsal = withRays(shape([[0.16, 0.13], [0.1, 0.25], [0.0, 0.33], [-0.12, 0.31], [-0.22, 0.2], [-0.27, 0.12], [0.16, 0.13]], dRays), M.fin);
      dorsal.rotation.y = -Math.PI / 2;
      F.add(dorsal);
      const pects = [-1, 1].map((s) => {
        const pv = new THREE.Group();
        pv.position.set(s * 0.12, -0.07, 0.14);
        const fin = new THREE.Mesh(shape([[0, 0], [0.12, -0.02], [0.17, -0.08], [0.13, -0.12], [0.03, -0.05], [0, 0]]), M.fin);
        fin.scale.x = s;
        fin.rotation.x = -Math.PI / 2;
        pv.add(fin);
        F.add(pv);
        return pv;
      });
      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, 0, -0.52);
      const tRays = [[-0.3, 0.24], [-0.22, 0.1], [-0.2, -0.08], [-0.3, -0.22]]; tRays.base = [0, 0];
      const tailFin = withRays(shape([[0, 0.03], [-0.14, 0.14], [-0.3, 0.27], [-0.33, 0.18], [-0.21, 0.01], [-0.33, -0.17], [-0.3, -0.25], [-0.14, -0.12], [0, -0.03]], tRays), M.fin);
      tailFin.rotation.y = -Math.PI / 2;
      tailPivot.add(tailFin);
      F.add(tailPivot);
      return { root: F, uTime, tailPivot, dorsal, pects };
    }

    /** Lượt 3 – Cá cây: bơi lượn chữ S giữa không trung, vẫy vây lưng/vây đuôi mềm mại */
    _spawnWoodFish(start, targetGetter, onHit) {
      const M = this._woodMats();
      const root = new THREE.Group();
      this.scene.add(root);
      const fish = this._buildWoodFish(M);
      fish.root.scale.setScalar(1.5);
      root.add(fish.root);
      const trail = this._createTrail('wood', 80, { mode: 2, coreHex: 0x2f8f3a, edgeHex: 0xb8ff8a });
      root.add(trail.sys.points);
      const tgt0 = targetGetter().clone();
      const fwd = new THREE.Vector3(tgt0.x - start.x, 0, tgt0.z - start.z);
      const dist = Math.max(2, fwd.length());
      fwd.normalize();
      const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
      const dur = THREE.MathUtils.clamp(dist / 8.5, 0.55, 0.95);
      const vfx = this;
      let hit = false;
      const prev = start.clone();
      const pos = new THREE.Vector3();
      const look = new THREE.Vector3();
      fish.root.position.copy(start);
      return this._add({
        obj: root,
        age: 0,
        duration: dur + 0.45,
        update(dt) {
          const t = Math.min(1, this.age / dur);
          const tgt = targetGetter();
          const e = t * t * (3 - 2 * t);
          pos.lerpVectors(start, tgt, e)
            .addScaledVector(side, Math.sin(t * Math.PI * 2.2) * 0.75 * (1 - t))
            .add(look.set(0, Math.sin(t * Math.PI) * 0.6, 0));
          if (hit) pos.addScaledVector(fwd, (this.age - dur) * 3);
          fish.root.position.copy(pos);
          look.subVectors(pos, prev);
          if (look.lengthSq() > 1e-7) fish.root.lookAt(look.normalize().add(pos));
          prev.copy(pos);
          fish.uTime.value = this.age;
          fish.tailPivot.rotation.y = Math.sin(this.age * 13 - 1.2) * 0.55;
          fish.dorsal.rotation.z = Math.sin(this.age * 9) * 0.08;
          fish.pects.forEach((p, i) => { p.rotation.z = (i ? -1 : 1) * (0.2 + Math.sin(this.age * 11) * 0.35); });
          if (!hit && t < 1) {
            trail.acc += dt * 90;
            const n = Math.floor(trail.acc);
            trail.acc -= n;
            vfx._emitTrail(trail, n, pos, 0.25, (v) => v.set((Math.random() - 0.5) * 0.5, 0.3 + Math.random() * 0.5, (Math.random() - 0.5) * 0.5), [0.3, 0.55], [0.16, 0.3]);
          }
          if (!hit && t >= 1) {
            hit = true;
            vfx._woodImpact(trail, tgt, 1);
            if (onHit) onHit();
          }
          if (hit) fish.root.scale.setScalar(Math.max(0.001, 1.5 * (1 - (this.age - dur) / 0.3)));
          vfx._tickTrail(trail, dt, 0.75, 1.2);
        },
      });
    }

    /**
     * THUỶ: mỗi đòn phóng 1 đầu rồng nước nhỏ (mõm, sừng, mắt phát sáng, bờm nước) + cổ ngắn tan thành dòng nước,
     * lao thẳng tới địch rồi vỡ tung thành bọt nước.
     */
    _spawnWaterDragonHead(start, targetGetter, onHit, comboIdx) {
      const root = new THREE.Group();
      this.scene.add(root);
      const waterMat = new THREE.MeshPhysicalMaterial({
        color: 0x0e6fd8, emissive: 0x06348a, emissiveIntensity: 0.6, roughness: 0.08, metalness: 0.05,
        clearcoat: 1.0, clearcoatRoughness: 0.05, transparent: true, opacity: 0.9,
        envMap: Game.envMap || null, envMapIntensity: 0.55,
      });
      const foamMat = new THREE.MeshPhysicalMaterial({
        color: 0x8fd2ff, emissive: 0x1f7fe0, emissiveIntensity: 0.2, roughness: 0.18, clearcoat: 1.0,
        transparent: true, opacity: 0.92, envMap: Game.envMap || null, envMapIntensity: 0.45,
      });
      const dragon = new EasternDragon({
        primaryColor: 0x2a9dff, bellyColor: 0xd8f6ff, hornColor: 0xbfeaff, eyeColor: 0xffffff,
        scale: 0.36, segmentCount: 5, segSpacing: 0.42,
      });
      dragon.root.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const old = o.material;
        if (old.isMeshStandardMaterial) {
          const hex = old.color.getHex();
          o.material = hex === 0xd8f6ff || hex === 0xbfeaff ? foamMat : waterMat;
          old.dispose();
        } else if (old.isMeshBasicMaterial && old.color.getHex() === 0xffffff) {
          old.color.setRGB(1.8, 2.6, 3.0); // mắt rồng phát sáng HDR
        }
      });
      // bờm nước: các vây nước cong vuốt ngược ra sau gáy
      const maneShape = new THREE.Shape();
      maneShape.moveTo(0, 0);
      maneShape.quadraticCurveTo(0.12, 0.08, 0.05, 0.42);
      maneShape.quadraticCurveTo(-0.02, 0.2, -0.06, 0.0);
      const maneGeo = new THREE.ShapeGeometry(maneShape, 12);
      const maneMat = new THREE.MeshPhysicalMaterial({
        color: 0x7fd4ff, emissive: 0x1f7fe0, emissiveIntensity: 0.5, roughness: 0.1, transparent: true, opacity: 0.7,
        side: THREE.DoubleSide, depthWrite: false,
      });
      const manes = [];
      for (let k = 0; k < 7; k++) {
        const a = -1.1 + (k / 6) * 2.2;
        const m = new THREE.Mesh(maneGeo, maneMat);
        m.position.set(Math.sin(a) * 0.32, 0.18 + Math.cos(a) * 0.1, -0.35);
        m.rotation.set(-1.9, 0, -a * 0.9);
        m.scale.setScalar(1.5 + (1 - Math.abs(a)) * 0.6);
        dragon.headGroup.add(m);
        manes.push(m);
      }
      root.add(dragon.root);
      const trail = this._createTrail('water', 110, { mode: 2, coreHex: 0xe8fbff, edgeHex: 0x2a9dff });
      root.add(trail.sys.points);

      const tgt0 = targetGetter().clone();
      const fwd = new THREE.Vector3().subVectors(tgt0, start);
      const dist = Math.max(1.5, fwd.length());
      fwd.normalize();
      const side = new THREE.Vector3(fwd.z, 0, -fwd.x).multiplyScalar(comboIdx % 2 ? -1 : 1);
      const flight = THREE.MathUtils.clamp(dist / 14, 0.22, 0.55);
      const head = new THREE.Vector3();
      const prev = start.clone();
      const look = new THREE.Vector3();
      const vfx = this;
      let hit = false;
      return this._add({
        obj: root,
        age: 0,
        duration: flight + 0.6,
        update(dt) {
          const t = Math.min(1, this.age / flight);
          const tgt = targetGetter();
          const e = 1 - Math.pow(1 - t, 2.2); // phóng vút ra rồi lao thẳng
          head.lerpVectors(start, tgt, e).addScaledVector(side, Math.sin(t * Math.PI) * 0.45).y += Math.sin(t * Math.PI) * 0.3;
          look.subVectors(head, prev);
          if (look.lengthSq() < 1e-7) look.copy(fwd);
          look.normalize().multiplyScalar(2).add(head);
          prev.copy(head);
          const grow = hit ? Math.max(0.001, 1 - (this.age - flight) / 0.22) : Math.min(1, 0.35 + this.age / 0.1);
          if (!hit) dragon.updatePose(head, look, grow, this.age * 2, 0.25 + t * 0.45);
          else dragon.root.scale.setScalar(grow);
          manes.forEach((m, i) => { m.rotation.z = (-1.1 + (i / 6) * 2.2) * -0.9 + Math.sin(this.age * 22 + i) * 0.15; });
          if (!hit) {
            // cổ rồng tan thành dòng nước + giọt bắn
            trail.acc += dt * 260;
            const n = Math.floor(trail.acc);
            trail.acc -= n;
            const tail = dragon._spinePoints[dragon._spinePoints.length - 1] || head;
            vfx._emitTrail(trail, n, tail, 0.18, (v) => v.set(-fwd.x * 1.2 + (Math.random() - 0.5) * 0.9, (Math.random() - 0.3) * 0.9, -fwd.z * 1.2 + (Math.random() - 0.5) * 0.9), [0.2, 0.45], [0.22, 0.42]);
          }
          if (!hit && t >= 1) {
            hit = true;
            vfx._emitTrail(trail, 50, tgt, 0.3, (v) => {
              const a = Math.random() * Math.PI * 2;
              const s = 1.5 + Math.random() * 2.6;
              v.set(Math.cos(a) * s, 0.8 + Math.random() * 2.4, Math.sin(a) * s);
            }, [0.3, 0.55], [0.3, 0.6]);
            vfx.spawnParticleBurst(tgt, 0x9fe6ff, 26, 5.5, 0.2, 0.55);
            vfx.spawnShockwave(tgt, 0x2a9dff, 1.6, 0.35);
            if (onHit) onHit();
          }
          vfx._tickTrail(trail, dt, 0.7, 2.2);
          trail.st.forEach((p) => { p.vel.y -= 4.5 * dt; }); // giọt nước rơi theo trọng lực
        },
      });
    }

    /**
     * BĂNG: 1 đám băng — nhiều tinh thể lục giác khúc xạ bay toả ra từ thanh đại kiếm rồi hội tụ vào địch,
     * kéo vệt sương lạnh, vỡ vụn tung bụi băng khi trúng.
     */
    _spawnIceShardCluster(start, targetGetter, onHit, comboIdx) {
      const root = new THREE.Group();
      this.scene.add(root);
      const M = Game.Models.createIceMaterials();
      M.crystal.envMap = Game.envMap || null;
      M.crystal.envMapIntensity = 1.4;
      const trail = this._createTrail('ice', 140, { mode: 1, coreHex: 0xf2fdff, edgeHex: 0x8fd8ff });
      root.add(trail.sys.points);

      const tgt0 = targetGetter().clone();
      const fwd = new THREE.Vector3().subVectors(tgt0, start);
      const dist = Math.max(1.5, fwd.length());
      fwd.normalize();
      const side = new THREE.Vector3(fwd.z, 0, -fwd.x).normalize();
      const up = new THREE.Vector3(0, 1, 0);
      const count = comboIdx % 3 === 2 ? 18 : 13;
      const flight = THREE.MathUtils.clamp(dist / 16, 0.22, 0.5);
      const shards = [];
      for (let i = 0; i < count; i++) {
        const r = 0.035 + Math.random() * 0.05;
        const h = 0.22 + Math.random() * 0.4;
        const m = new THREE.Mesh(Game.Models.createIceCrystalGeo(r, h), M.crystal);
        m.geometry.translate(0, -h * 0.5, 0);
        const spreadA = (Math.random() - 0.5) * 2.2;
        const spreadB = (Math.random() - 0.5) * 1.4;
        shards.push({
          m,
          delay: Math.random() * 0.09,
          // điểm bay vòng ra ngoài (toả hình nón) rồi hội tụ về mục tiêu
          ctrl: new THREE.Vector3().copy(start).addScaledVector(fwd, dist * 0.45).addScaledVector(side, spreadA).addScaledVector(up, 0.4 + spreadB),
          jitter: new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.5),
          spin: (Math.random() - 0.5) * 10,
          done: false,
        });
        m.position.copy(start);
        m.scale.setScalar(0.01);
        root.add(m);
      }
      const vfx = this;
      const p = new THREE.Vector3();
      const q = new THREE.Vector3();
      const dir = new THREE.Vector3();
      const yAxis = new THREE.Vector3(0, 1, 0);
      let hit = false;
      return this._add({
        obj: root,
        age: 0,
        duration: flight + 0.75,
        update(dt) {
          const tgt = targetGetter();
          for (let i = 0; i < shards.length; i++) {
            const s = shards[i];
            const t = (this.age - s.delay) / flight;
            if (t <= 0) continue;
            if (t >= 1) {
              if (!s.done) {
                s.done = true;
                s.m.position.copy(tgt).add(s.jitter);
                vfx._emitTrail(trail, 4, s.m.position, 0.2, (v) => v.set((Math.random() - 0.5) * 2.4, Math.random() * 1.2, (Math.random() - 0.5) * 2.4), [0.4, 0.8], [0.3, 0.55]);
                if (!hit) {
                  hit = true;
                  vfx.spawnParticleBurst(tgt, 0xd8f6ff, 30, 5, 0.18, 0.6);
                  vfx.spawnShockwave(tgt, 0x8fd8ff, 1.5, 0.4);
                  if (onHit) onHit();
                }
              }
              // găm vào rồi vỡ vụn tan biến
              const k = Math.max(0, 1 - (this.age - s.delay - flight) / 0.35);
              s.m.scale.setScalar(Math.max(0.001, k));
              continue;
            }
            // Bezier bậc 2: start → ctrl → tgt (+ lệch nhẹ để các mảnh găm toả quanh mục tiêu)
            const u = 1 - t;
            p.copy(start).multiplyScalar(u * u).addScaledVector(s.ctrl, 2 * u * t).addScaledVector(q.copy(tgt).add(s.jitter), t * t);
            dir.subVectors(p, s.m.position);
            s.m.position.copy(p);
            if (dir.lengthSq() > 1e-8) s.m.quaternion.setFromUnitVectors(yAxis, dir.normalize());
            s.m.rotateY(s.spin * this.age);
            s.m.scale.setScalar(Math.min(1, t * 5));
            if (Math.random() < 0.6) vfx._emitTrail(trail, 1, p, 0.05, (v) => v.set((Math.random() - 0.5) * 0.3, -0.2 - Math.random() * 0.4, (Math.random() - 0.5) * 0.3), [0.35, 0.7], [0.18, 0.32]);
          }
          vfx._tickTrail(trail, dt, 0.6, 1.4);
        },
      });
    }

    clearAll() {
      for (let i = 0; i < this.effects.length; i++) {
        this._disposeObject(this.effects[i].obj);
        if (this.effects[i].extraObj) this._disposeObject(this.effects[i].extraObj);
      }
      this.effects.length = 0;
      for (let i = 0; i < this.floatingTexts.length; i++) {
        if (this.floatingTexts[i].el.parentNode) {
          this.floatingTexts[i].el.parentNode.removeChild(this.floatingTexts[i].el);
        }
      }
      this.floatingTexts.length = 0;
    }
  }

  Game.VFX = {
    VFXManager,
    EasternDragon,
  };
})(window);
