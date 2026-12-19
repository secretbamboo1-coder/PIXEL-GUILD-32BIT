/**
 * PIXEL GUILD 32-BIT — 32x32 5-Tone RPG Chibi Sprite & Animated 32-Bit Guild Hall Renderer
 * Upgraded from 16-bit (24x24, 3-tone) to rich PS1/GBA-SP/HD-2D inspired 32-bit pixel art:
 *  - 32x32 character grid with 5-tone shading (specular, highlight, base, shadow, deep)
 *  - Selective tinted outlines (sel-out) & colored luminous irises
 *  - Dynamic Day/Night Guild Hall lighting, stained glass rays, lantern glow & floating XP FX
 */
(function (global) {
  'use strict';

  const OUTLINE = '#1f152e';
  const CHEEK_BASE = '#ff8fab';
  const CHEEK_SOFT = 'rgba(255, 143, 171, 0.55)';

  // --- 32-Bit 5-Tone Color Ramp Helpers ---
  function hexToRgb(hex) {
    const clean = (hex || '#888888').replace('#', '');
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean.padEnd(6, '0');
    const num = parseInt(full, 16);
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255,
    };
  }

  function rgbToHex(r, g, b) {
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    return (
      '#' +
      [clamp(r), clamp(g), clamp(b)]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function shadeColor(hex, percent, hueShift = 0) {
    const { r, g, b } = hexToRgb(hex);
    if (percent > 0) {
      // Warm highlight shift for 32-bit vibrancy
      return rgbToHex(
        r + (255 - r) * percent + hueShift * 6,
        g + (255 - g) * percent + hueShift * 3,
        b + (255 - b) * percent
      );
    }
    // Cool indigo-tinted shadow shift (classic 32-bit pixel art hue shifting!)
    const f = 1 + percent;
    return rgbToHex(
      r * f * 0.96,
      g * f * 0.94,
      Math.min(255, b * f * 1.06 + Math.abs(percent) * 18)
    );
  }

  function makeRamp32(baseHex) {
    return {
      spec: shadeColor(baseHex, 0.48, 1),
      hi: shadeColor(baseHex, 0.24, 0.5),
      base: baseHex,
      sh: shadeColor(baseHex, -0.22),
      deep: shadeColor(baseHex, -0.44),
      line: shadeColor(baseHex, -0.66),
    };
  }

  function makePlotter(ctx, ox, oy, s) {
    return {
      px(x, y, color, w = 1, h = 1) {
        ctx.fillStyle = color;
        ctx.fillRect(
          Math.round(ox + x * s),
          Math.round(oy + y * s),
          Math.ceil(w * s),
          Math.ceil(h * s)
        );
      },
      rectRaw(x, y, w, h, color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
      },
    };
  }

  /**
   * Draw a 32x32 32-Bit RPG Chibi Character
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} appearance - { skin, hairColor, hairStyle, outfitColor, outfitStyle, accessory, eyeColor }
   * @param {Object} opts - { x, y, scale, frame, pose, blink, seated, auraColor }
   */
  function drawCharacter32(ctx, appearance, opts = {}) {
    const app = appearance || {};
    const scale = opts.scale || 4;
    const ox = opts.x || 0;
    const oy = opts.y || 0;
    const frame = opts.frame || 0;
    const pose = opts.pose || 'idle'; // idle | work | quest | happy | coffee | focus
    const blink = Boolean(opts.blink);
    const seated = Boolean(opts.seated);

    const skin = makeRamp32(app.skin || '#ffd7ba');
    const hair = makeRamp32(app.hairColor || '#4a314d');
    const outfit = makeRamp32(app.outfitColor || '#ff6b8b');
    const pants = makeRamp32('#3d4666');
    const eye = makeRamp32(app.eyeColor || '#4c3a7a');
    const boots = makeRamp32('#5b4157');

    // Smooth 4-frame 32-bit breathing / bouncing animation
    const f4 = frame % 4;
    let bobY = 0;
    if (pose === 'happy') {
      bobY = f4 === 1 ? -2.2 : f4 === 2 ? -1.4 : f4 === 3 ? -0.4 : 0;
    } else if (pose === 'work' || pose === 'quest' || pose === 'focus') {
      bobY = f4 % 2 === 1 ? 0.5 : -0.2;
    } else {
      bobY = f4 === 1 || f4 === 2 ? -0.5 : 0;
    }

    const p = makePlotter(ctx, ox, oy + bobY * scale, scale);
    const pStatic = makePlotter(ctx, ox, oy, scale);

    // 0. Optional 32-bit soft aura behind character
    if (pose === 'focus' || pose === 'quest') {
      const auraPulse = f4 % 2 === 0 ? 0.22 : 0.34;
      const auraCol = opts.auraColor || `rgba(255, 198, 70, ${auraPulse})`;
      pStatic.px(7, 8, auraCol, 18, 20);
      pStatic.px(5, 11, auraCol, 22, 14);
    }

    // 1. Soft Layered Ground Shadow (stays grounded)
    if (!seated) {
      pStatic.px(9, 29, 'rgba(24, 15, 42, 0.28)', 14, 2);
      pStatic.px(11, 28, 'rgba(24, 15, 42, 0.16)', 10, 1);
      pStatic.px(10, 30, 'rgba(24, 15, 42, 0.14)', 12, 1);
    }

    // 2. Back Hair Layer
    drawHairBack32(p, app.hairStyle || 'bob', hair);

    // 3. Legs & 32-bit Boots (hidden if seated)
    if (!seated) {
      const stepL = pose === 'happy' && f4 === 1 ? -1 : 0;
      const stepR = pose === 'happy' && f4 === 3 ? -1 : 0;
      // Left leg
      p.px(10, 24 + stepL, OUTLINE, 5, 6);
      p.px(11, 24 + stepL, pants.base, 3, 3);
      p.px(11, 24 + stepL, pants.hi, 1, 2);
      p.px(13, 25 + stepL, pants.sh, 1, 2);
      // Left boot
      p.px(10, 27 + stepL, boots.deep, 5, 2);
      p.px(11, 27 + stepL, boots.base, 3, 2);
      p.px(11, 27 + stepL, boots.hi, 2, 1);
      // Right leg
      p.px(17, 24 + stepR, OUTLINE, 5, 6);
      p.px(18, 24 + stepR, pants.base, 3, 3);
      p.px(18, 24 + stepR, pants.hi, 1, 2);
      p.px(20, 25 + stepR, pants.sh, 1, 2);
      // Right boot
      p.px(17, 27 + stepR, boots.deep, 5, 2);
      p.px(18, 27 + stepR, boots.base, 3, 2);
      p.px(18, 27 + stepR, boots.hi, 2, 1);
    }

    // 4. Torso, Outfit & Animated Arms (5-tone shaded)
    drawOutfit32(p, app.outfitStyle || 'hoodie', outfit, skin, pose, frame);

    // 5. Shaded Neck + Chin Cast Shadow
    p.px(14, 17, skin.deep, 4, 2);
    p.px(15, 18, skin.sh, 2, 1);

    // 6. 32-Bit Rounded Chibi Head (14x12 interior)
    // Sel-out outer contour
    p.px(10, 5, hair.line, 12, 1);
    p.px(8, 6, OUTLINE, 16, 1);
    p.px(7, 7, OUTLINE, 18, 9);
    p.px(8, 16, OUTLINE, 16, 1);
    p.px(10, 17, OUTLINE, 12, 1);

    // Ears with inner shadow
    p.px(6, 11, OUTLINE, 2, 4);
    p.px(7, 12, skin.base, 1, 2);
    p.px(7, 13, skin.sh, 1, 1);
    p.px(24, 11, OUTLINE, 2, 4);
    p.px(24, 12, skin.base, 1, 2);
    p.px(24, 13, skin.sh, 1, 1);

    // Skin 5-tone fill
    p.px(10, 6, skin.spec, 12, 1);
    p.px(8, 7, skin.hi, 16, 2);
    p.px(8, 9, skin.base, 16, 6);
    p.px(9, 15, skin.base, 14, 1);
    p.px(10, 16, skin.sh, 12, 1);
    // Subtle cheek/jaw ambient shading
    p.px(8, 14, skin.sh, 1, 2);
    p.px(23, 14, skin.sh, 1, 2);

    // 7. Cute 32-Bit Face (Layered Blush, Luminous 3x4 Eyes, Expressive Mouth)
    p.px(8, 14, CHEEK_SOFT, 3, 1);
    p.px(9, 14, CHEEK_BASE, 2, 1);
    p.px(21, 14, CHEEK_SOFT, 3, 1);
    p.px(21, 14, CHEEK_BASE, 2, 1);

    if (pose === 'happy') {
      // Sparkling ^ ^ eyes
      p.px(10, 12, OUTLINE, 1, 1);
      p.px(11, 11, OUTLINE, 2, 1);
      p.px(13, 12, OUTLINE, 1, 1);

      p.px(18, 12, OUTLINE, 1, 1);
      p.px(19, 11, OUTLINE, 2, 1);
      p.px(21, 12, OUTLINE, 1, 1);

      // Cheerful open smile
      p.px(14, 14, OUTLINE, 4, 1);
      p.px(14, 15, '#d9486b', 4, 2);
      p.px(15, 16, '#ff8fab', 2, 1);
    } else if (blink) {
      // Peaceful curved blink
      p.px(10, 13, OUTLINE, 4, 1);
      p.px(18, 13, OUTLINE, 4, 1);
      p.px(15, 15, '#c46379', 2, 1);
    } else {
      // Big 32-Bit Luminous RPG Eyes (3x4 with iris ramp + dual catchlights!)
      // Left eye
      p.px(10, 11, OUTLINE, 3, 1); // upper lash
      p.px(10, 12, eye.deep, 3, 3);
      p.px(11, 12, eye.base, 2, 2);
      p.px(11, 14, eye.hi, 2, 1); // bottom iris glow
      p.px(10, 12, '#ffffff', 1, 1); // main specular catchlight
      p.px(12, 13, 'rgba(255,255,255,0.65)', 1, 1); // secondary sparkle

      // Right eye
      p.px(19, 11, OUTLINE, 3, 1);
      p.px(19, 12, eye.deep, 3, 3);
      p.px(20, 12, eye.base, 2, 2);
      p.px(20, 14, eye.hi, 2, 1);
      p.px(19, 12, '#ffffff', 1, 1);
      p.px(21, 13, 'rgba(255,255,255,0.65)', 1, 1);

      if (pose === 'focus' || pose === 'quest') {
        // Determined RPG eyebrows
        p.px(10, 10, hair.deep, 3, 1);
        p.px(19, 10, hair.deep, 3, 1);
        p.px(15, 15, OUTLINE, 2, 1);
      } else {
        // Warm smile
        p.px(15, 15, '#c46379', 2, 1);
        p.px(14, 14, 'rgba(196,99,121,0.4)', 1, 1);
        p.px(17, 14, 'rgba(196,99,121,0.4)', 1, 1);
      }
    }

    // 8. Front Hair & Specular Hair Band
    drawHairFront32(p, app.hairStyle || 'bob', hair);

    // 9. 32-Bit Accessories
    drawAccessory32(p, app.accessory || 'none', outfit, frame);

    // 10. Pose Props & 32-Bit Floating Particles
    if (pose === 'coffee') {
      // Detailed steaming ceramic café cup
      p.px(22, 19, OUTLINE, 6, 6);
      p.px(23, 20, '#fff9ee', 4, 4);
      p.px(23, 20, '#ffffff', 1, 3);
      p.px(25, 23, '#e8d8c0', 2, 1);
      p.px(27, 21, '#fff9ee', 1, 2); // handle
      p.px(23, 20, '#7c4d2b', 4, 1); // coffee crema
      const st = frame % 2;
      p.px(24 + st, 17, 'rgba(255,255,255,0.85)', 1, 2);
      p.px(25 - st, 15, 'rgba(255,255,255,0.55)', 1, 2);
    } else if (pose === 'happy') {
      const fy = f4 % 2 === 0 ? 1 : 0;
      // Glowing pixel heart
      p.px(25, 3 + fy, '#ff4d7d', 2, 1);
      p.px(28, 3 + fy, '#ff4d7d', 2, 1);
      p.px(25, 4 + fy, '#ff6b98', 5, 1);
      p.px(26, 5 + fy, '#ff4d7d', 3, 1);
      p.px(27, 6 + fy, '#d93664', 1, 1);
      p.px(26, 4 + fy, '#ffd6e5', 1, 1);
      // Golden star sparkle
      p.px(3, 4 - fy, '#ffca3a', 1, 3);
      p.px(2, 5 - fy, '#ffca3a', 3, 1);
      p.px(3, 5 - fy, '#ffffff', 1, 1);
    } else if (pose === 'focus' || pose === 'quest') {
      const fy = f4 % 2;
      p.px(3, 7 + fy, '#ff595e', 2, 3);
      p.px(3, 6 + fy, '#ffca3a', 2, 1);
      p.px(27, 6 - fy, '#ffca3a', 2, 3);
      p.px(28, 5 - fy, '#ff595e', 1, 1);
      p.px(14 + fy, 0, '#fff3b0', 1, 2);
      p.px(17 - fy, 0, '#ffca3a', 1, 2);
    }
  }

  function drawOutfit32(p, style, outfit, skin, pose, frame) {
    // Base torso (12x7 interior with 5-tone shading)
    p.px(9, 18, OUTLINE, 14, 7);
    p.px(10, 18, outfit.base, 12, 6);
    p.px(10, 18, outfit.hi, 12, 2);
    p.px(11, 18, outfit.spec, 4, 1);
    p.px(10, 22, outfit.sh, 12, 1);
    p.px(10, 23, outfit.deep, 12, 1);

    if (style === 'hoodie') {
      p.px(11, 18, outfit.spec, 10, 1);
      p.px(13, 19, '#ffffff', 1, 3);
      p.px(18, 19, '#ffffff', 1, 3);
      p.px(13, 22, '#ffe08a', 1, 1);
      p.px(18, 22, '#ffe08a', 1, 1);
      p.px(12, 21, outfit.sh, 8, 3);
      p.px(13, 21, outfit.deep, 6, 1);
    } else if (style === 'cardigan') {
      p.px(13, 18, '#fff9ee', 6, 6);
      p.px(14, 19, '#ede0ca', 4, 1);
      p.px(15, 20, outfit.deep, 1, 1);
      p.px(15, 22, outfit.deep, 1, 1);
      p.px(10, 21, outfit.sh, 2, 2);
      p.px(20, 21, outfit.sh, 2, 2);
    } else if (style === 'overalls') {
      p.px(10, 18, '#fffaf2', 12, 3);
      p.px(12, 18, outfit.base, 2, 6);
      p.px(18, 18, outfit.base, 2, 6);
      p.px(12, 20, outfit.base, 8, 4);
      p.px(12, 20, outfit.hi, 8, 1);
      p.px(12, 20, '#ffca3a', 2, 1);
      p.px(18, 20, '#ffca3a', 2, 1);
      p.px(14, 22, outfit.sh, 4, 2);
    } else if (style === 'blazer') {
      p.px(13, 18, '#ffffff', 6, 4);
      p.px(15, 18, '#ff5c8a', 2, 4);
      p.px(15, 22, '#c73866', 2, 1);
      p.px(11, 20, outfit.hi, 2, 2);
      p.px(19, 20, outfit.hi, 2, 2);
      p.px(19, 21, '#ffca3a', 1, 1); // lapel pin
    } else if (style === 'striped') {
      p.px(10, 19, '#ffffff', 12, 1);
      p.px(10, 21, '#ffffff', 12, 1);
      p.px(10, 23, '#e8e2f0', 12, 1);
    } else if (style === 'sweater') {
      p.px(11, 18, outfit.spec, 10, 1);
      // 32-bit diamond knit motif
      p.px(15, 20, '#fff9ee', 2, 1);
      p.px(14, 21, '#fff9ee', 4, 1);
      p.px(15, 22, '#fff9ee', 2, 1);
    } else if (style === 'cloak') {
      // 32-Bit RPG Adventurer Cloak with golden clasp
      p.px(8, 18, OUTLINE, 16, 7);
      p.px(9, 19, outfit.base, 14, 5);
      p.px(9, 19, outfit.hi, 14, 1);
      p.px(10, 23, outfit.deep, 12, 1);
      p.px(14, 19, '#ffca3a', 4, 2);
      p.px(15, 19, '#fff9db', 2, 1);
      p.px(14, 21, outfit.sh, 4, 3);
    } else if (style === 'armor') {
      // 32-Bit Knight Breastplate with metallic speculars
      p.px(10, 18, '#9aa8c7', 12, 6);
      p.px(11, 18, '#dce6fa', 10, 2);
      p.px(12, 18, '#ffffff', 4, 1);
      p.px(10, 22, '#5c6a8a', 12, 2);
      p.px(14, 19, outfit.base, 4, 4); // guild tabard stripe
      p.px(15, 20, '#ffca3a', 2, 2); // gold crest
    }

    // Arms (animated per pose)
    const f2 = frame % 2;
    if (pose === 'happy') {
      p.px(6, 15, OUTLINE, 3, 5);
      p.px(7, 17, outfit.base, 2, 2);
      p.px(7, 16, skin.base, 2, 1);
      p.px(23, 15, OUTLINE, 3, 5);
      p.px(23, 17, outfit.base, 2, 2);
      p.px(23, 16, skin.base, 2, 1);
    } else if (pose === 'work' || pose === 'quest' || pose === 'focus') {
      const lY = f2 === 0 ? 20 : 21;
      const rY = f2 === 0 ? 21 : 20;
      p.px(6, 18, OUTLINE, 3, 5);
      p.px(7, 19, outfit.base, 2, 2);
      p.px(7, lY + 1, skin.base, 2, 1);
      p.px(23, 18, OUTLINE, 3, 5);
      p.px(23, 19, outfit.base, 2, 2);
      p.px(23, rY + 1, skin.base, 2, 1);
    } else {
      p.px(6, 18, OUTLINE, 3, 6);
      p.px(7, 19, outfit.hi, 2, 1);
      p.px(7, 20, outfit.base, 2, 2);
      p.px(7, 22, skin.base, 2, 2);
      p.px(23, 18, OUTLINE, 3, 6);
      p.px(23, 19, outfit.hi, 2, 1);
      p.px(23, 20, outfit.base, 2, 2);
      p.px(23, 22, skin.base, 2, 2);
    }
  }

  function drawHairBack32(p, style, hair) {
    if (style === 'long') {
      p.px(5, 7, OUTLINE, 22, 16);
      p.px(6, 8, hair.deep, 20, 14);
      p.px(6, 9, hair.sh, 3, 12);
      p.px(23, 9, hair.sh, 3, 12);
      p.px(7, 10, hair.base, 2, 10);
      p.px(23, 10, hair.base, 2, 10);
    } else if (style === 'bob') {
      p.px(6, 7, OUTLINE, 20, 12);
      p.px(7, 8, hair.sh, 18, 10);
      p.px(7, 9, hair.base, 2, 7);
      p.px(23, 9, hair.base, 2, 7);
    } else if (style === 'twintails') {
      p.px(2, 10, OUTLINE, 6, 11);
      p.px(3, 11, hair.base, 4, 9);
      p.px(4, 11, hair.hi, 2, 3);
      p.px(3, 17, hair.sh, 4, 3);
      p.px(5, 10, '#ff6b98', 3, 2);
      p.px(6, 10, '#ffd6e5', 1, 1);

      p.px(24, 10, OUTLINE, 6, 11);
      p.px(25, 11, hair.base, 4, 9);
      p.px(26, 11, hair.hi, 2, 3);
      p.px(25, 17, hair.sh, 4, 3);
      p.px(24, 10, '#ff6b98', 3, 2);
      p.px(25, 10, '#ffd6e5', 1, 1);
    } else if (style === 'ponytail') {
      p.px(23, 6, OUTLINE, 7, 12);
      p.px(24, 7, hair.base, 5, 10);
      p.px(25, 8, hair.hi, 2, 3);
      p.px(24, 14, hair.sh, 5, 3);
      p.px(23, 7, '#ffca3a', 2, 3);
    } else if (style === 'curly') {
      p.px(5, 5, OUTLINE, 22, 14);
      p.px(6, 6, hair.sh, 20, 12);
      p.px(6, 8, hair.base, 3, 8);
      p.px(23, 8, hair.base, 3, 8);
    } else if (style === 'bun') {
      p.px(6, 1, OUTLINE, 6, 6);
      p.px(7, 2, hair.base, 4, 4);
      p.px(8, 2, hair.hi, 2, 2);
      p.px(8, 2, hair.spec, 1, 1);

      p.px(20, 1, OUTLINE, 6, 6);
      p.px(21, 2, hair.base, 4, 4);
      p.px(22, 2, hair.hi, 2, 2);
      p.px(22, 2, hair.spec, 1, 1);
    }
  }

  function drawHairFront32(p, style, hair) {
    // Main crown volume
    p.px(8, 4, OUTLINE, 16, 2);
    p.px(6, 5, OUTLINE, 20, 5);
    p.px(9, 5, hair.base, 14, 4);
    p.px(7, 6, hair.base, 18, 4);

    // 32-bit glossy dual-band hair sheen
    p.px(10, 6, hair.hi, 5, 1);
    p.px(17, 6, hair.hi, 5, 1);
    p.px(11, 6, hair.spec, 2, 1);
    p.px(18, 6, hair.spec, 2, 1);

    if (style === 'spiky') {
      p.px(8, 2, OUTLINE, 4, 3);
      p.px(9, 3, hair.base, 2, 2);
      p.px(13, 1, OUTLINE, 6, 4);
      p.px(14, 2, hair.hi, 4, 2);
      p.px(15, 2, hair.spec, 2, 1);
      p.px(20, 2, OUTLINE, 4, 3);
      p.px(21, 3, hair.base, 2, 2);
      // Spiky bangs
      p.px(9, 9, hair.sh, 3, 2);
      p.px(14, 9, hair.base, 4, 3);
      p.px(20, 9, hair.sh, 3, 2);
    } else if (style === 'curly') {
      p.px(6, 4, OUTLINE, 20, 3);
      p.px(7, 5, hair.base, 18, 4);
      p.px(6, 8, hair.base, 3, 5);
      p.px(23, 8, hair.base, 3, 5);
      p.px(9, 9, hair.sh, 4, 2);
      p.px(14, 9, hair.base, 4, 2);
      p.px(19, 9, hair.sh, 4, 2);
    } else if (style === 'parted') {
      p.px(8, 9, hair.base, 7, 2);
      p.px(17, 9, hair.base, 7, 1);
      p.px(8, 10, hair.sh, 2, 3);
      p.px(22, 10, hair.sh, 2, 3);
    } else {
      // Soft layered bangs & cheek locks
      p.px(8, 9, hair.base, 16, 1);
      p.px(9, 10, hair.sh, 3, 1);
      p.px(14, 10, hair.base, 4, 1);
      p.px(20, 10, hair.sh, 3, 1);
      p.px(7, 10, hair.base, 2, 5);
      p.px(23, 10, hair.base, 2, 5);
      p.px(7, 14, hair.sh, 2, 1);
      p.px(23, 14, hair.sh, 2, 1);
    }
  }

  function drawAccessory32(p, accessory, outfit, frame) {
    if (accessory === 'glasses') {
      const f = '#3b2952';
      p.px(9, 11, f, 5, 1);
      p.px(9, 15, f, 5, 1);
      p.px(9, 11, f, 1, 5);
      p.px(13, 11, f, 1, 5);
      p.px(14, 12, f, 4, 1); // bridge
      p.px(18, 11, f, 5, 1);
      p.px(18, 15, f, 5, 1);
      p.px(18, 11, f, 1, 5);
      p.px(22, 11, f, 1, 5);
      // Tinted specular glass
      p.px(10, 12, 'rgba(170, 232, 255, 0.38)', 3, 3);
      p.px(19, 12, 'rgba(170, 232, 255, 0.38)', 3, 3);
      p.px(10, 12, 'rgba(255, 255, 255, 0.7)', 1, 1);
      p.px(19, 12, 'rgba(255, 255, 255, 0.7)', 1, 1);
    } else if (accessory === 'cat_headphones') {
      const band = '#ff7aa8';
      const hi = '#ffc2d9';
      p.px(6, 4, OUTLINE, 20, 2);
      p.px(7, 4, band, 18, 1);
      // Cat ears
      p.px(6, 1, OUTLINE, 5, 4);
      p.px(7, 2, band, 3, 2);
      p.px(8, 2, hi, 1, 1);
      p.px(21, 1, OUTLINE, 5, 4);
      p.px(22, 2, band, 3, 2);
      p.px(23, 2, hi, 1, 1);
      // Ear cups
      p.px(5, 10, OUTLINE, 3, 5);
      p.px(6, 11, band, 1, 3);
      p.px(24, 10, OUTLINE, 3, 5);
      p.px(25, 11, band, 1, 3);
    } else if (accessory === 'beanie') {
      p.px(7, 2, OUTLINE, 18, 6);
      p.px(8, 3, outfit.base, 16, 4);
      p.px(10, 3, outfit.hi, 6, 1);
      p.px(6, 5, OUTLINE, 20, 3);
      p.px(7, 6, outfit.hi, 18, 2);
      p.px(13, 0, OUTLINE, 6, 3);
      p.px(14, 1, outfit.spec, 4, 1);
    } else if (accessory === 'beret') {
      p.px(6, 2, OUTLINE, 18, 5);
      p.px(7, 3, '#e04569', 16, 3);
      p.px(9, 3, '#ff7a98', 7, 1);
      p.px(14, 0, OUTLINE, 3, 3);
    } else if (accessory === 'hairclip') {
      p.px(20, 8, '#ffca3a', 3, 3);
      p.px(21, 8, '#fff8c9', 1, 1);
    } else if (accessory === 'headset') {
      p.px(6, 4, '#363d54', 20, 2);
      p.px(5, 10, OUTLINE, 3, 5);
      p.px(6, 11, '#4ecdc4', 1, 3);
      p.px(24, 10, OUTLINE, 3, 5);
      p.px(25, 11, '#4ecdc4', 1, 3);
      p.px(21, 15, OUTLINE, 4, 1);
      p.px(20, 15, '#4ecdc4', 1, 1);
    } else if (accessory === 'sprout') {
      const sway = frame % 2;
      p.px(15, 2, '#3d9956', 2, 3);
      p.px(12 + sway, 1, '#52c47c', 3, 2);
      p.px(17 + sway, 0, '#72e096', 3, 2);
      p.px(18 + sway, 0, '#c2f7d4', 1, 1);
    } else if (accessory === 'crown') {
      p.px(9, 1, OUTLINE, 14, 5);
      p.px(10, 2, '#ffca3a', 12, 3);
      p.px(10, 1, '#ffca3a', 3, 1);
      p.px(14, 0, OUTLINE, 4, 3);
      p.px(15, 1, '#fff8c9', 2, 2);
      p.px(19, 1, '#ffca3a', 3, 1);
      p.px(15, 4, '#ff4d7d', 2, 1);
      p.px(11, 4, '#4ecdc4', 1, 1);
      p.px(20, 4, '#4ecdc4', 1, 1);
    } else if (accessory === 'wizard_hat') {
      p.px(5, 4, OUTLINE, 22, 3);
      p.px(6, 5, '#52348c', 20, 1);
      p.px(9, 2, OUTLINE, 14, 3);
      p.px(10, 3, '#724bc2', 12, 2);
      p.px(12, 0, OUTLINE, 8, 3);
      p.px(13, 1, '#9d76e8', 6, 1);
      p.px(10, 4, '#ffca3a', 12, 1);
      p.px(15, 4, '#fff8c9', 2, 1);
    } else if (accessory === 'halo') {
      const fy = frame % 2;
      p.px(10, 1 + fy, 'rgba(255, 202, 58, 0.4)', 12, 2);
      p.px(11, 1 + fy, '#ffca3a', 10, 1);
      p.px(13, 1 + fy, '#fffbe0', 6, 1);
    } else if (accessory === 'hood') {
      p.px(6, 3, OUTLINE, 20, 5);
      p.px(7, 4, '#2a3047', 18, 3);
      p.px(9, 4, '#465075', 8, 1);
      p.px(6, 7, '#2a3047', 3, 7);
      p.px(23, 7, '#2a3047', 3, 7);
    }
  }

  const GUILD_ICONS = [
    { id: 'shield', label: 'โล่กิลด์' },
    { id: 'crown', label: 'มงกุฎ' },
    { id: 'sword', label: 'ดาบคู่' },
    { id: 'dragon', label: 'มังกร' },
    { id: 'star', label: 'ดวงดาว' },
    { id: 'gem', label: 'คริสตัล' },
    { id: 'potion', label: 'โพชั่น' },
    { id: 'cat', label: 'แมวน้อย' },
  ];

  /**
   * Draw selectable 32-bit Guild Crest emblem for header & settings
   */
  function drawGuildCrest32(canvas, iconId = 'shield') {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const unit = Math.max(1, Math.floor((canvas.width - 4) / 16));
    const offset = Math.floor((canvas.width - unit * 16) / 2);
    const p = makePlotter(ctx, offset, offset, unit);

    if (iconId === 'crown') {
      p.px(2, 4, OUTLINE, 12, 9);
      p.px(3, 3, OUTLINE, 2, 2);
      p.px(7, 2, OUTLINE, 2, 3);
      p.px(11, 3, OUTLINE, 2, 2);
      p.px(3, 5, '#ffca3a', 10, 7);
      p.px(3, 4, '#ffe787', 2, 2);
      p.px(7, 3, '#fff8c9', 2, 3);
      p.px(11, 4, '#ffe787', 2, 2);
      p.px(3, 10, '#e09f1f', 10, 2);
      p.px(7, 7, '#ff4d7d', 2, 2);
      p.px(4, 8, '#4ecdc4', 1, 1);
      p.px(11, 8, '#4ecdc4', 1, 1);
    } else if (iconId === 'sword') {
      // Crossed 32-bit RPG blades
      p.px(2, 2, OUTLINE, 4, 4);
      p.px(10, 2, OUTLINE, 4, 4);
      p.px(3, 3, '#e2e8f0', 2, 2);
      p.px(11, 3, '#e2e8f0', 2, 2);
      p.px(5, 5, '#cbd5e1', 2, 2);
      p.px(9, 5, '#cbd5e1', 2, 2);
      p.px(7, 7, '#ffffff', 2, 2);
      p.px(5, 9, '#94a3b8', 2, 2);
      p.px(9, 9, '#94a3b8', 2, 2);
      // Gold hilts
      p.px(3, 10, '#ffca3a', 3, 2);
      p.px(10, 10, '#ffca3a', 3, 2);
      p.px(2, 12, '#7a5233', 2, 2);
      p.px(12, 12, '#7a5233', 2, 2);
    } else if (iconId === 'dragon') {
      p.px(3, 2, OUTLINE, 10, 12);
      p.px(4, 3, '#e63946', 8, 9);
      p.px(5, 4, '#ff6b6b', 5, 4);
      p.px(2, 1, '#ffca3a', 3, 3); // horn L
      p.px(11, 1, '#ffca3a', 3, 3); // horn R
      p.px(5, 6, '#fff3b0', 2, 2); // eye L
      p.px(9, 6, '#fff3b0', 2, 2); // eye R
      p.px(6, 10, '#ff9f1c', 4, 3); // flame breath
      p.px(7, 11, '#fff8c9', 2, 2);
    } else if (iconId === 'star') {
      p.px(7, 1, OUTLINE, 2, 14);
      p.px(1, 6, OUTLINE, 14, 3);
      p.px(4, 4, OUTLINE, 8, 8);
      p.px(7, 2, '#ffca3a', 2, 12);
      p.px(2, 7, '#ffca3a', 12, 2);
      p.px(5, 5, '#ffe787', 6, 6);
      p.px(6, 6, '#ffffff', 2, 2);
    } else if (iconId === 'gem') {
      p.px(4, 2, OUTLINE, 8, 12);
      p.px(2, 5, OUTLINE, 12, 6);
      p.px(5, 3, '#4ecdc4', 6, 10);
      p.px(3, 6, '#2ec4b6', 10, 4);
      p.px(5, 4, '#a8f9f3', 3, 4);
      p.px(6, 5, '#ffffff', 2, 2);
      p.px(8, 8, '#1d8f85', 3, 3);
    } else if (iconId === 'potion') {
      p.px(6, 1, OUTLINE, 4, 3);
      p.px(7, 2, '#c69363', 2, 2); // cork
      p.px(5, 4, OUTLINE, 6, 2);
      p.px(3, 6, OUTLINE, 10, 8);
      p.px(4, 7, '#e2e8f0', 8, 6);
      p.px(4, 9, '#ff5c8a', 8, 4);
      p.px(5, 10, '#ff8fab', 3, 2);
      p.px(5, 7, '#ffffff', 1, 2);
    } else if (iconId === 'cat') {
      p.px(3, 2, OUTLINE, 3, 3);
      p.px(10, 2, OUTLINE, 3, 3);
      p.px(3, 4, OUTLINE, 10, 9);
      p.px(4, 3, '#ffbe55', 2, 2);
      p.px(10, 3, '#ffbe55', 2, 2);
      p.px(4, 5, '#ffd180', 8, 7);
      p.px(5, 7, OUTLINE, 2, 2);
      p.px(9, 7, OUTLINE, 2, 2);
      p.px(7, 9, '#ff6b8b', 2, 1);
      p.px(5, 10, '#ff9bb8', 1, 1);
      p.px(10, 10, '#ff9bb8', 1, 1);
    } else {
      // Default 'shield'
      p.px(3, 1, OUTLINE, 10, 11);
      p.px(4, 12, OUTLINE, 8, 2);
      p.px(6, 14, OUTLINE, 4, 2);
      p.px(4, 2, '#ffca3a', 8, 10);
      p.px(5, 12, '#e09f1f', 6, 1);
      p.px(7, 13, '#e09f1f', 2, 1);
      p.px(5, 3, '#4f3b8c', 6, 8);
      p.px(5, 3, '#725ac1', 3, 4);
      p.px(7, 4, '#fff8c9', 2, 6);
      p.px(5, 6, '#fff8c9', 6, 2);
      p.px(7, 6, '#ff5c8a', 2, 2);
      p.px(7, 6, '#ffffff', 1, 1);
    }
  }

  /**
   * Live 32-Bit Animated Mobile Guild Hall Scene
   * Virtual resolution: 384 x 216, rendered at 2x (768 x 432) for razor-sharp mobile pixels!
   */
  class GuildHall32Scene {
    constructor(canvas, onSelectMember) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onSelectMember = onSelectMember;
      this.scale = 2; // 384*2=768, 216*2=432
      this.members = [];
      this.currentUserId = null;
      this.guildName = 'PIXEL GUILD';
      this.theme = 'day';
      this.tick = 0;
      this.hitboxes = [];
      this.fxPopups = []; // { text, color, x, y, life, maxLife }
      this.particles = []; // { x, y, vx, vy, color, size, life }
      this._bindEvents();
    }

    setTheme(theme) {
      this.theme = theme;
    }

    setGuildData({ guildName, members, currentUserId }) {
      this.guildName = guildName || 'PIXEL GUILD';
      this.members = Array.isArray(members) ? members : [];
      this.currentUserId = currentUserId || null;
    }

    spawnXpBurst(memberId, text, color = '#ffca3a') {
      const hb = this.hitboxes.find((h) => h.member.id === memberId);
      const cx = hb ? hb.cx : 192;
      const cy = hb ? hb.y : 120;
      this.fxPopups.push({
        text,
        color,
        x: cx,
        y: cy - 6,
        life: 90,
        maxLife: 90,
      });
      for (let i = 0; i < 10; i++) {
        const angle = (Math.PI * 2 * i) / 10;
        this.particles.push({
          x: cx,
          y: cy + 8,
          vx: Math.cos(angle) * (0.45 + Math.random() * 0.6),
          vy: Math.sin(angle) * (0.45 + Math.random() * 0.6) - 0.5,
          color: i % 2 === 0 ? color : '#ff6b98',
          size: i % 3 === 0 ? 2 : 1.5,
          life: 45 + Math.floor(Math.random() * 20),
        });
      }
    }

    _bindEvents() {
      const handleTap = (clientX, clientY) => {
        const rect = this.canvas.getBoundingClientRect();
        const vx = ((clientX - rect.left) / rect.width) * (this.canvas.width / this.scale);
        const vy = ((clientY - rect.top) / rect.height) * (this.canvas.height / this.scale);
        for (let i = this.hitboxes.length - 1; i >= 0; i--) {
          const hb = this.hitboxes[i];
          if (vx >= hb.x && vx <= hb.x + hb.w && vy >= hb.y && vy <= hb.y + hb.h) {
            if (this.onSelectMember) this.onSelectMember(hb.member.id);
            return;
          }
        }
      };

      this.canvas.addEventListener('click', (e) => {
        handleTap(e.clientX, e.clientY);
      });
    }

    render(tick) {
      this.tick = tick;
      const ctx = this.ctx;
      const s = this.scale;
      const p = makePlotter(ctx, 0, 0, s);
      const isNight = this.theme === 'night';

      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

      // 1. Rich 32-Bit Stone & Timber Guild Hall Backdrop
      this._drawHallArchitecture(p, ctx, isNight);

      // 2. Guild Props (Quest Board, Café Bar, Cozy Rug, Torch Lanterns)
      this._drawFurniture(p, isNight);

      // 3. Arrange ALL Guild Members dynamically across the hall
      this.hitboxes = [];
      const slots = this._computeMemberSlots(this.members.length);
      const animFrame = Math.floor(tick / 12);

      // Sort by Y so depth overlapping looks authentic!
      const placed = this.members.map((m, idx) => ({
        member: m,
        slot: slots[idx % slots.length],
        idx,
      }));
      placed.sort((a, b) => a.slot.y - b.slot.y);

      placed.forEach(({ member, slot, idx }) => {
        const isSelf = member.id === this.currentUserId;
        const blink = (tick + idx * 31) % 130 < 6;
        const pose =
          member.status === 'break'
            ? 'coffee'
            : member.status === 'quest'
            ? 'quest'
            : member.status === 'happy'
            ? 'happy'
            : 'idle';

        // Gentle wandering sway for liveliness
        const swayX = Math.sin((tick + idx * 47) / 48) * 2.2;
        const cx = slot.x + swayX;
        const cy = slot.y;

        // Draw 32x32 sprite at 1.25x virtual (2.5x canvas) = crisp 40x40 virtual footprint
        const spriteScale = 1.25 * s;
        drawCharacter32(ctx, member.appearance, {
          x: Math.round(cx * s),
          y: Math.round(cy * s),
          scale: spriteScale,
          frame: animFrame + idx,
          pose,
          blink,
        });

        // Current User Crown/Arrow Pointer
        if (isSelf) {
          const arrowBob = Math.round(Math.sin(tick / 10) * 1.5);
          p.px(cx + 18, cy - 6 + arrowBob, '#ffca3a', 4, 2);
          p.px(cx + 19, cy - 4 + arrowBob, '#ffca3a', 2, 2);
          p.px(cx + 19, cy - 6 + arrowBob, '#ffffff', 2, 1);
        }

        // Active Quest Indicator (! badge if they have pending quests)
        if (member.activeQuestCount > 0) {
          const qBob = Math.round(Math.cos(tick / 11 + idx) * 1);
          p.px(cx + 30, cy + 2 + qBob, OUTLINE, 8, 9);
          p.px(cx + 31, cy + 3 + qBob, '#ff5c8a', 6, 7);
          p.px(cx + 33, cy + 4 + qBob, '#ffffff', 2, 3);
          p.px(cx + 33, cy + 8 + qBob, '#ffffff', 2, 1);
        }

        // 32-Bit Nameplate + LV pill underneath character
        const label = member.nickname || member.name || 'Hero';
        const lvText = `LV.${member.level || 1}`;
        ctx.save();
        ctx.font = `700 ${Math.round(5.8 * s)}px "IBM Plex Sans Thai", sans-serif`;
        const nameW = ctx.measureText(label).width / s;
        const pillW = Math.max(38, Math.min(72, nameW + 18));
        const pillX = cx + 20 - pillW / 2;
        const pillY = cy + 40;

        p.px(pillX, pillY, isSelf ? '#ffca3a' : OUTLINE, pillW, 10);
        p.px(
          pillX + 1,
          pillY + 1,
          isNight ? 'rgba(27, 20, 48, 0.92)' : 'rgba(255, 250, 240, 0.94)',
          pillW - 2,
          8
        );

        ctx.fillStyle = isNight ? '#f8f3ff' : '#261a38';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label.slice(0, 10), (pillX + pillW / 2) * s, (pillY + 5.3) * s);

        // Mini LV tag at top-left of sprite
        ctx.font = `700 ${Math.round(4.6 * s)}px "Silkscreen", monospace`;
        p.px(cx - 1, cy + 32, OUTLINE, 18, 7);
        p.px(cx, cy + 33, isSelf ? '#ff6b8b' : '#6c5ce7', 16, 5);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(lvText, (cx + 8) * s, (cy + 35.8) * s);
        ctx.restore();

        this.hitboxes.push({
          member,
          x: cx,
          y: cy - 4,
          w: 40,
          h: 54,
          cx: cx + 20,
          cy: cy + 16,
        });
      });

      // 4. Atmospheric Light Beams & Night Lantern Glow
      this._drawLightingOverlay(ctx, isNight);

      // 5. Floating XP Popups & Sparkle Particles
      this._updateAndDrawFx(ctx, p, s);
    }

    _computeMemberSlots(count) {
      // Pre-crafted cozy Guild Hall positions for up to 12 members (wraps gracefully for more)
      const baseSlots = [
        { x: 172, y: 102 }, // Center Guild Carpet (hero spot)
        { x: 102, y: 98 },  // Left of Carpet
        { x: 242, y: 98 },  // Right of Carpet
        { x: 46, y: 120 },  // Near Quest Board
        { x: 298, y: 118 }, // Near Café Bar
        { x: 136, y: 138 }, // Front Left Lounge
        { x: 212, y: 138 }, // Front Right Lounge
        { x: 78, y: 148 },  // Far Front Left
        { x: 270, y: 148 }, // Far Front Right
        { x: 174, y: 74 },  // Back Hall Center
        { x: 112, y: 74 },  // Back Hall Left
        { x: 238, y: 74 },  // Back Hall Right
      ];
      if (count <= baseSlots.length) return baseSlots;
      const extra = [];
      for (let i = baseSlots.length; i < count; i++) {
        extra.push({
          x: 34 + ((i * 53) % 310),
          y: 84 + ((i * 29) % 72),
        });
      }
      return baseSlots.concat(extra);
    }

    _drawHallArchitecture(p, ctx, isNight) {
      // Upper Stone & Timber Wall (y: 0..64)
      p.px(0, 0, isNight ? '#241b3d' : '#efe1c6', 384, 62);
      // 32-bit subtle stone brick & timber panels
      for (let x = 0; x < 384; x += 24) {
        p.px(x, 0, isNight ? '#2c224a' : '#e5d2b0', 2, 54);
        p.px(x + 2, 0, isNight ? '#1d1533' : '#f7ecda', 1, 54);
      }
      // Top Ceiling Beam
      p.px(0, 0, isNight ? '#161028' : '#7a5233', 384, 7);
      p.px(0, 6, isNight ? '#352759' : '#9c6c46', 384, 2);

      // Wainscoting Wooden Lower Wall
      p.px(0, 46, isNight ? '#342652' : '#b88454', 384, 16);
      p.px(0, 46, isNight ? '#4d3a78' : '#d6a472', 384, 2);
      p.px(0, 62, OUTLINE, 384, 2);

      // 32-Bit Polished Wooden Plank Floor (y: 64..216)
      p.px(0, 64, isNight ? '#2f2442' : '#d8a873', 384, 152);
      for (let y = 64; y < 216; y += 10) {
        p.px(0, y, isNight ? '#271d38' : '#c99761', 384, 1);
        p.px(0, y + 1, isNight ? '#362a4d' : '#e2b583', 384, 1);
        const offset = (y / 10) % 2 === 0 ? 0 : 18;
        for (let x = offset; x < 384; x += 36) {
          p.px(x, y, isNight ? '#231933' : '#be8c57', 1, 10);
        }
      }

      // Arched Stained-Glass Guild Windows (Left & Right)
      [34, 304].forEach((wx) => {
        p.px(wx, 12, OUTLINE, 44, 32);
        p.px(wx + 2, 14, isNight ? '#12183b' : '#7dd3fc', 40, 28);
        if (isNight) {
          p.px(wx + 8, 18, '#fff7b2', 2, 2);
          p.px(wx + 28, 22, '#e2d4ff', 2, 2);
          p.px(wx + 18, 27, '#fff7b2', 1, 1);
          p.px(wx + 31, 16, '#ffe588', 5, 5);
          p.px(wx + 33, 16, '#12183b', 3, 3); // crescent moon
        } else {
          // Daytime fluffy clouds & sunshine sky
          p.px(wx + 2, 14, '#bae6fd', 40, 10);
          p.px(wx + 8, 20, '#ffffff', 12, 4);
          p.px(wx + 11, 18, '#ffffff', 6, 2);
          p.px(wx + 24, 26, '#ffffff', 10, 3);
        }
        // Window wooden mullions
        p.px(wx + 21, 14, isNight ? '#281e42' : '#7a5233', 2, 28);
        p.px(wx + 2, 27, isNight ? '#281e42' : '#7a5233', 40, 2);
        p.px(wx - 2, 43, isNight ? '#3c2d5e' : '#8f613d', 48, 3);
      });

      // Center Custom Guild Name Royal Banner!
      const bx = 114;
      const bw = 156;
      p.px(bx - 4, 11, '#ffca3a', bw + 8, 3);
      p.px(bx, 14, OUTLINE, bw, 27);
      p.px(bx + 2, 15, isNight ? '#3f286e' : '#6a3fa8', bw - 4, 24);
      p.px(bx + 2, 15, isNight ? '#583b96' : '#8558c9', bw - 4, 3);
      p.px(bx + 4, 17, '#ffca3a', bw - 8, 1);
      p.px(bx + 4, 36, '#ffca3a', bw - 8, 1);
      // Banner bottom fringe
      for (let fx = bx + 4; fx < bx + bw - 4; fx += 6) {
        p.px(fx, 41, '#ffca3a', 3, 2);
      }

      // Render Custom Guild Name text on the banner
      const s = this.scale;
      ctx.save();
      ctx.font = `700 ${Math.round(8.2 * s)}px "Chakra Petch", "IBM Plex Sans Thai", sans-serif`;
      ctx.fillStyle = '#1b102d';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const title = (this.guildName || 'PIXEL GUILD').slice(0, 22);
      ctx.fillText(title, (bx + bw / 2) * s + 2, 27 * s + 2);
      ctx.fillStyle = '#fff5c2';
      ctx.fillText(title, (bx + bw / 2) * s, 27 * s);
      ctx.restore();
    }

    _drawFurniture(p, isNight) {
      // Grand Royal 32-Bit Guild Carpet (Center Floor)
      p.px(92, 86, isNight ? '#4f2042' : '#b83b5e', 200, 96);
      p.px(96, 90, isNight ? '#702e5e' : '#d64e73', 192, 88);
      p.px(99, 93, '#ffca3a', 186, 2);
      p.px(99, 173, '#ffca3a', 186, 2);
      p.px(99, 93, '#ffca3a', 2, 82);
      p.px(283, 93, '#ffca3a', 2, 82);
      // Center emblem diamond on carpet
      p.px(184, 126, '#ffca3a', 16, 16);
      p.px(187, 129, isNight ? '#4f2042' : '#b83b5e', 10, 10);

      // Left Wall: Wooden Quest Notice Board (with pinned scrolls!)
      p.px(12, 54, OUTLINE, 52, 34);
      p.px(14, 56, '#7a5233', 48, 30);
      p.px(17, 59, '#c69363', 42, 24);
      // Pinned Quest Scrolls
      p.px(20, 62, '#fff8e7', 10, 11);
      p.px(24, 61, '#ff5c8a', 2, 2);
      p.px(22, 65, '#9e8a78', 6, 1);
      p.px(22, 68, '#9e8a78', 5, 1);

      p.px(34, 61, '#fef0c7', 11, 13);
      p.px(39, 60, '#4ecdc4', 2, 2);
      p.px(36, 65, '#9e8a78', 7, 1);
      p.px(36, 68, '#9e8a78', 6, 1);

      p.px(48, 64, '#fff8e7', 9, 10);
      p.px(52, 63, '#ffca3a', 2, 2);

      // Right Side: Cozy Guild Potion & Coffee Counter
      p.px(312, 58, OUTLINE, 60, 28);
      p.px(314, 60, isNight ? '#4a3569' : '#9c6c46', 56, 24);
      p.px(314, 60, isNight ? '#684c91' : '#cfa074', 56, 5);
      // Espresso / Potion Brewer
      p.px(322, 50, OUTLINE, 14, 12);
      p.px(324, 52, '#5c6a8a', 10, 8);
      p.px(326, 54, '#4ecdc4', 4, 2);
      // Glowing HP & MP Potions on counter
      p.px(344, 54, OUTLINE, 6, 7);
      p.px(345, 56, '#ff5c8a', 4, 4);
      p.px(346, 56, '#ffd6e5', 1, 2);
      p.px(354, 54, OUTLINE, 6, 7);
      p.px(355, 56, '#4ecdc4', 4, 4);
      p.px(356, 56, '#c7fffb', 1, 2);

      // Wall Lanterns (Flickering warm pixel flames)
      const flicker = this.tick % 16 < 8 ? 0 : 1;
      [94, 284].forEach((lx) => {
        p.px(lx, 24, OUTLINE, 8, 12);
        p.px(lx + 1, 25, '#3b2d4d', 6, 2);
        p.px(lx + 1, 27, '#ff9f1c', 6, 7);
        p.px(lx + 2, 28 + flicker, '#fff3b0', 4, 4);
        p.px(lx + 3, 29, '#ffffff', 2, 2);
      });

      // Decorative 32-Bit Potted Guild Plants
      [
        { x: 10, y: 174 },
        { x: 356, y: 174 },
      ].forEach((pl) => {
        p.px(pl.x + 2, pl.y + 14, OUTLINE, 14, 12);
        p.px(pl.x + 4, pl.y + 16, '#c26a4a', 10, 8);
        p.px(pl.x + 4, pl.y + 16, '#e08967', 4, 2);
        p.px(pl.x, pl.y + 4, '#2d7a4d', 18, 12);
        p.px(pl.x + 2, pl.y, '#40a868', 14, 10);
        p.px(pl.x + 5, pl.y + 2, '#72e096', 6, 4);
      });
    }

    _drawLightingOverlay(ctx, isNight) {
      const s = this.scale;
      ctx.save();
      if (isNight) {
        // Cozy warm lantern glows in night mode
        [98, 288].forEach((lx) => {
          const grad = ctx.createRadialGradient(lx * s, 30 * s, 4, lx * s, 30 * s, 68 * s);
          grad.addColorStop(0, 'rgba(255, 200, 90, 0.28)');
          grad.addColorStop(1, 'rgba(255, 200, 90, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        });
        ctx.fillStyle = 'rgba(18, 12, 42, 0.22)';
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      } else {
        // Warm 32-bit diagonal sunbeams from stained windows
        ctx.fillStyle = 'rgba(255, 248, 210, 0.14)';
        [36, 306].forEach((wx) => {
          ctx.beginPath();
          ctx.moveTo(wx * s, 44 * s);
          ctx.lineTo((wx + 40) * s, 44 * s);
          ctx.lineTo((wx + 66) * s, 140 * s);
          ctx.lineTo((wx + 10) * s, 140 * s);
          ctx.closePath();
          ctx.fill();
        });
      }
      ctx.restore();
    }

    _updateAndDrawFx(ctx, p, s) {
      // Sparkle particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += 0.018;
        pt.life -= 1;
        if (pt.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.px(pt.x, pt.y, pt.color, pt.size, pt.size);
      }

      // Floating +10 XP / +2 XP popups
      ctx.save();
      ctx.font = `700 ${Math.round(7.5 * s)}px "Silkscreen", "Chakra Petch", monospace`;
      ctx.textAlign = 'center';
      for (let i = this.fxPopups.length - 1; i >= 0; i--) {
        const fx = this.fxPopups[i];
        fx.y -= 0.35;
        fx.life -= 1;
        if (fx.life <= 0) {
          this.fxPopups.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.min(1, fx.life / 25);
        ctx.fillStyle = '#1b102d';
        ctx.fillText(fx.text, fx.x * s + 2, fx.y * s + 2);
        ctx.fillStyle = fx.color;
        ctx.fillText(fx.text, fx.x * s, fx.y * s);
      }
      ctx.restore();
    }
  }

  global.Sprites32 = {
    drawCharacter32,
    drawGuildCrest32,
    GUILD_ICONS,
    GuildHall32Scene,
    makeRamp32,
  };
})(window);
