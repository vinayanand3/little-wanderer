import * as THREE from 'three';
import { FIND_SUBJECTS } from './finds.mjs';
import { paintSubject } from './sketches.js';

// The collection's sketch subjects in the world: each one fades in on the path when its light,
// weather and luck allow, idles gently, and wears a faint sparkle until it has been sketched.

const TEXTURE_HEIGHT = 160;

function subjectTexture(find) {
  const surface = document.createElement('canvas');
  surface.height = TEXTURE_HEIGHT;
  surface.width = Math.round(TEXTURE_HEIGHT * find.sprite.aspect);
  paintSubject(surface.getContext('2d'), find.id, surface.width, surface.height);
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

export function createFindSubjects(group, quad, sparkleTexture) {
  const resources = new Set();
  let entries = [];

  function clear() {
    for (const entry of entries) {
      group.remove(entry.mesh, entry.glint);
    }
    for (const resource of resources) resource.dispose();
    resources.clear();
    entries = [];
  }

  function configure(sceneId) {
    clear();
    for (const find of FIND_SUBJECTS) {
      if (find.sceneId !== sceneId) continue;
      const texture = subjectTexture(find);
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, opacity: 0 });
      resources.add(texture);
      resources.add(material);
      const { h, aspect, y } = find.sprite;
      const mesh = new THREE.Mesh(quad, material);
      mesh.scale.set(h * aspect, h, 1);
      mesh.position.set(find.x, y + h / 2, 0);
      // Behind the traveler and dog, so they can stand in front of what they are sketching.
      mesh.renderOrder = 44;
      mesh.visible = false;
      const glintMaterial = new THREE.MeshBasicMaterial({
        map: sparkleTexture, transparent: true, depthTest: false, depthWrite: false, opacity: 0,
        blending: THREE.AdditiveBlending, color: 0xfff1c8,
      });
      resources.add(glintMaterial);
      const glint = new THREE.Mesh(quad, glintMaterial);
      glint.scale.set(0.16, 0.16, 1);
      glint.renderOrder = 45;
      glint.visible = false;
      group.add(mesh, glint);
      entries.push({ find, mesh, material, glint, glintMaterial, shown: 0, phase: find.x * 1.7 });
    }
  }

  // visible: ids on the path now. collected: ids already in the journal.
  function animate({ visible, collected, time, dt, reducedMotion, grade, activity, activityTime = 0 }) {
    for (const entry of entries) {
      const { find, mesh, material, glint, glintMaterial } = entry;
      const wanted = visible.has(find.id) ? 1 : 0;
      entry.shown = reducedMotion ? wanted : THREE.MathUtils.damp(entry.shown, wanted, 1.6, dt);
      if (entry.shown < 0.01 && !wanted) entry.shown = 0;
      mesh.visible = entry.shown > 0;
      glint.visible = mesh.visible && !collected.has(find.id);
      if (!mesh.visible) continue;
      const { h, aspect, y, motion } = find.sprite;
      const t = reducedMotion ? 0 : time + entry.phase;
      const w = h * aspect;
      let dx = 0;
      let dy = 0;
      let sx = 1;
      let sy = 1;
      let rot = 0;
      if (motion === 'breathe') {
        sy = 1 + Math.sin(t * 1.6) * 0.012;
      } else if (motion === 'sway') {
        rot = Math.sin(t * 0.9) * 0.025;
      } else if (motion === 'bob' || motion === 'swim') {
        dy = Math.sin(t * 1.2) * 0.012;
        dx = motion === 'swim' ? Math.sin(t * 0.18) * 0.35 : 0;
      } else if (motion === 'hop') {
        const cycle = t % 3.2;
        dy = cycle > 2.7 ? Math.sin(((cycle - 2.7) / 0.5) * Math.PI) * 0.05 : 0;
      } else if (motion === 'flutter') {
        sx = 1 + Math.sin(t * 7) * 0.01;
      }
      // While being sketched the subject holds still and looks a touch brighter.
      if (activity === find.id) {
        dy *= 0.3;
        dx *= 0.3;
      }
      mesh.position.set(find.x + dx, y + h * (0.5 * sy) + dy, 0);
      mesh.scale.set(w * sx, h * sy, 1);
      mesh.rotation.z = rot;
      material.opacity = entry.shown;
      material.color.copy(grade);
      if (activity === find.id) material.color.multiplyScalar(1 + Math.min(1, activityTime) * 0.08);
      if (glint.visible) {
        const pulse = reducedMotion ? 0.5 : 0.35 + 0.65 * Math.max(0, Math.sin(time * 1.4 + entry.phase));
        glint.position.set(find.x + w * 0.32, y + h * 1.02 + (reducedMotion ? 0 : Math.sin(time * 0.8) * 0.03), 0);
        glintMaterial.opacity = entry.shown * pulse * 0.7;
      }
    }
  }

  return { configure, animate, dispose: clear };
}
