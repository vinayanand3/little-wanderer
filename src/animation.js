import * as THREE from "three";

// [world height, horizontal anchor (0..1 across the image)] per pose. A sprite sheet adds
// [columns, rows, frames]: frames run left to right, top to bottom, one walk cycle in all.
const poses = {
    traveler: {
        idle: [1.327, 0.498],
        walk: [1.306, 0.515],
        hop: [1.304, 0.431],
        gait: [1.306, 0.515, 3, 2, 6],
        sit: [0.841, 0.341],
        pet: [0.926, 0.547],
    },
    dog: {
        idle: [0.546, 0.438],
        walk: [0.525, 0.527],
        gait: [0.525, 0.527, 4, 2, 8],
        sit: [0.562, 0.543],
        sniff: [0.505, 0.521],
        happy: [0.542, 0.461],
    },
};

const optionalPoses = new Set(["traveler/hop", "dog/happy"]);

const actorVertexShader = `
    varying vec2 local;
    void main() {
        local = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

const DEFAULT_RIM_COLOR = 0xffffff;
const DEFAULT_WARM_COLOR = 0xffb45c;

const actorFragmentShader = `
    uniform sampler2D sourcePose;
    uniform sampler2D targetPose;
    uniform vec3 sourceShape;
    uniform vec3 targetShape;
    uniform vec3 sourceGrid;
    uniform vec3 targetGrid;
    uniform vec3 tint;
    uniform float blend;
    uniform float gait;
    uniform float rhythm;
    uniform float breathing;
    uniform float wag;
    uniform float bob;
    uniform float lean;
    uniform float headX;
    uniform float headY;
    uniform float hem;
    uniform float isDog;
    uniform vec3 rimColor;
    uniform float rimStrength;
    uniform float rimDirX;
    uniform vec3 warmColor;
    uniform float warmGlow;
    uniform float warmDirX;
    varying vec2 local;

    vec4 paintAt(sampler2D tex, vec3 shape, vec3 grid, vec2 worldOffset) {
        vec2 point = local + worldOffset;
        float height = point.y / shape.y;
        float torso = smoothstep(0.12, 0.88, height);
        // Secondary motion, as an inverse warp: the body rises over each passing step while
        // the feet stay planted, leans into its pace, and the head and coat hem trail a little.
        float body = smoothstep(0.06, 0.4, height);
        point.y -= body * bob;
        point.x -= lean * max(point.y, 0.0) * smoothstep(0.0, 0.3, height);
        float headMask = isDog > 0.5
            ? smoothstep(0.08, 0.3, point.x / shape.x) * smoothstep(0.5, 0.72, height)
            : smoothstep(0.7, 0.84, height);
        point.x -= headMask * headX;
        point.y -= headMask * headY;
        float hemMask = (1.0 - isDog) * smoothstep(0.2, 0.33, height) * (1.0 - smoothstep(0.4, 0.58, height));
        point.x -= hemMask * hem;
        point.x -= torso * breathing * 0.17;
        point.y -= torso * breathing;
        float back = smoothstep(0.04, 0.30, -point.x);
        float tail = back * smoothstep(0.11, 0.58, height);
        point.x -= wag * tail;
        point.y -= wag * tail * 0.72;
        vec2 sampleUv = vec2(point.x / shape.x + shape.z, point.y / shape.y);

        // Keep texture2D outside divergent branches so mipmap derivatives never spike
        // along the UV rectangle boundary, and fade cleanly inside the sprite margin.
        float inside =
            smoothstep(0.001, 0.004, sampleUv.x) *
            smoothstep(0.001, 0.004, 1.0 - sampleUv.x) *
            smoothstep(0.001, 0.004, sampleUv.y) *
            smoothstep(0.001, 0.004, 1.0 - sampleUv.y);
        vec2 clampedUv = clamp(sampleUv, vec2(0.002), vec2(0.998));
        vec2 finalUv = clampedUv;
        if (grid.z > 0.5) {
            float frame = min(grid.z - 1.0, floor(gait * grid.z));
            vec2 cell = vec2(mod(frame, grid.x), grid.y - 1.0 - floor(frame / grid.x));
            finalUv = (cell + clampedUv) / grid.xy;
        }
        return texture2D(tex, finalUv) * inside;
    }

    void main() {
        vec4 a = paintAt(sourcePose, sourceShape, sourceGrid, vec2(0.0));
        vec4 b = paintAt(targetPose, targetShape, targetGrid, vec2(0.0));
        float opacity = mix(a.a, b.a, blend);
        if (opacity < 0.009) discard;
        vec3 color = mix(a.rgb * a.a, b.rgb * b.a, blend) / opacity;
        vec3 lit = color * tint;

        if (rimStrength > 0.001) {
            vec2 rimStep = vec2(rimDirX * 0.026, 0.022) * targetShape.y;
            float rimNeighbor = mix(
                paintAt(sourcePose, sourceShape, sourceGrid, rimStep).a,
                paintAt(targetPose, targetShape, targetGrid, rimStep).a,
                blend
            );
            float rimEdge = clamp(opacity - rimNeighbor, 0.0, 1.0);
            float verticalLift = smoothstep(0.04, 0.35, local.y / targetShape.y);
            float rimMask = smoothstep(0.06, 0.72, rimEdge) * (0.45 + 0.55 * verticalLift);
            lit += mix(color, vec3(1.0), 0.55) * rimColor * (rimStrength * 0.62 * rimMask);
        }

        if (warmGlow > 0.001) {
            float normalizedX = clamp((local.x / max(0.1, targetShape.x)) * 2.0, -1.0, 1.0);
            float facingLight = clamp(0.55 + 0.45 * normalizedX * warmDirX, 0.15, 1.0);
            float bodyWrap = facingLight * (0.65 + 0.35 * (1.0 - smoothstep(0.35, 0.98, local.y / targetShape.y)));

            vec2 warmStep = vec2(warmDirX * 0.028, 0.012) * targetShape.y;
            float warmNeighbor = mix(
                paintAt(sourcePose, sourceShape, sourceGrid, warmStep).a,
                paintAt(targetPose, targetShape, targetGrid, warmStep).a,
                blend
            );
            float warmEdge = smoothstep(0.05, 0.68, clamp(opacity - warmNeighbor, 0.0, 1.0));

            lit += color * warmColor * (warmGlow * 0.52 * bodyWrap);
            lit += mix(color, vec3(1.0), 0.42) * warmColor * (warmGlow * 0.48 * warmEdge);
        }

        gl_FragColor = vec4(lit, opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

function createShadow(radius, depth, order) {
    const material = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: { opacity: { value: 0.36 } },
        vertexShader: `
            varying vec2 point;
            void main() {
                point = uv * 2.0 - 1.0;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform float opacity;
            varying vec2 point;
            void main() {
                float softness = max(0.0, 1.0 - dot(point, point));
                gl_FragColor = vec4(0.049, 0.032, 0.021, opacity * softness * softness);
                #include <colorspace_fragment>
            }
        `,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius, depth), material);
    mesh.renderOrder = order;
    return mesh;
}

function selectPose(animation, mode, available) {
    if (animation === "walk" || animation === "trot") return "gait";
    if (animation === "hop") return available.hop ? "hop" : "walk";
    if (animation === "wag") return "idle";
    if (animation === "happy") return available.happy ? "happy" : "sit";
    if (animation === "interact" && available.pet) return "pet";
    if (available[animation]) return animation;
    if (mode === "rest" || mode === "waterfall") return "sit";
    return "idle";
}

function makeActor(group, artwork, species, order) {
    const isDog = species === "dog";
    const idle = artwork.idle;
    const geometry = new THREE.PlaneGeometry(3, 2);
    geometry.translate(0, 0.93, 0);
    const material = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        vertexShader: actorVertexShader,
        fragmentShader: actorFragmentShader,
        uniforms: {
            sourcePose: { value: idle.texture },
            targetPose: { value: idle.texture },
            sourceShape: { value: idle.shape },
            targetShape: { value: idle.shape },
            sourceGrid: { value: idle.grid },
            targetGrid: { value: idle.grid },
            tint: { value: new THREE.Color() },
            blend: { value: 1 },
            gait: { value: 0 },
            rhythm: { value: 0 },
            breathing: { value: 0 },
            wag: { value: 0 },
            bob: { value: 0 },
            lean: { value: 0 },
            headX: { value: 0 },
            headY: { value: 0 },
            hem: { value: 0 },
            isDog: { value: isDog ? 1 : 0 },
            rimColor: { value: new THREE.Color(DEFAULT_RIM_COLOR) },
            rimStrength: { value: 0 },
            rimDirX: { value: -0.7 },
            warmColor: { value: new THREE.Color(DEFAULT_WARM_COLOR) },
            warmGlow: { value: 0 },
            warmDirX: { value: 0 },
        },
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = order;
    const shadow = createShadow(isDog ? 0.86 : 0.70, isDog ? 0.16 : 0.18, 50);
    group.add(shadow, mesh);

    let active = "idle";
    let lastChange = 0;
    let strideAmplitude = 0;
    let lastTime = 0;
    let lastX = null;
    let smoothVx = 0;
    // Little damped springs for the parts that follow the body: they lag behind changes in
    // speed and settle with a soft overshoot instead of snapping.
    const spring = (stiffness, damping) => ({ x: 0, v: 0, stiffness, damping });
    const leanSpring = spring(38, 9);
    const headSpring = spring(70, 9);
    const hemSpring = spring(55, 5.5);
    const stepSpring = (sp, target, dt) => {
        sp.v += ((target - sp.x) * sp.stiffness - sp.v * sp.damping) * dt;
        sp.x += sp.v * dt;
        return sp.x;
    };
    const idleSeed = order * 1.7;
    const u = material.uniforms;

    return {
        render(state, { time, mode, reducedMotion, tint, rimColor, rimStrength, rimDirX, localLight }) {
            const next = selectPose(state.animation, mode, artwork);
            if (next !== active) {
                u.sourcePose.value = u.targetPose.value;
                u.sourceShape.value = u.targetShape.value;
                u.sourceGrid.value = u.targetGrid.value;
                u.targetPose.value = artwork[next].texture;
                u.targetShape.value = artwork[next].shape;
                u.targetGrid.value = artwork[next].grid;
                active = next;
                lastChange = time;
            }
            const dt = Math.min(0.05, Math.max(0, time - lastTime));
            lastTime = time;
            const walking = state.animation === "walk" || state.animation === "trot";
            // Ground covered in one full walk cycle. A little longer than the drawn step, so the
            // legs move at an unhurried pace (about two and a half steps a second for her).
            const stride = isDog ? 0.55 : 0.85;
            strideAmplitude = THREE.MathUtils.damp(strideAmplitude, walking ? 1 : 0, 18, dt);
            u.blend.value = reducedMotion ? 1 : THREE.MathUtils.smoothstep(time - lastChange, 0, 0.24);
            const gaitPhase = ((state.distance || 0) % stride) / stride;
            u.gait.value = gaitPhase;
            u.rhythm.value = strideAmplitude * (reducedMotion ? 0.42 : 1);

            // Speed along the facing direction, smoothed, and how fast it is changing.
            const facingNow = state.facing < 0 ? -1 : 1;
            const rawVx = typeof state.vx === "number"
                ? state.vx
                : (lastX === null || dt <= 0 ? 0 : (state.x - lastX) / dt);
            lastX = state.x;
            const previousVx = smoothVx;
            smoothVx = THREE.MathUtils.damp(smoothVx, rawVx * facingNow, 12, dt);
            const accel = dt > 0 ? (smoothVx - previousVx) / dt : 0;
            const pace = THREE.MathUtils.clamp(Math.abs(smoothVx) / (isDog ? 1.6 : 1.1), 0, 1.2);
            const height = isDog ? 0.53 : 1.32;

            if (reducedMotion || dt <= 0) {
                u.bob.value = 0;
                u.lean.value = 0;
                u.headX.value = 0;
                u.headY.value = 0;
                u.hem.value = 0;
            } else {
                // Highest as one leg passes the other, lowest as a heel lands: twice per cycle.
                const passing = 0.5 - 0.5 * Math.cos(gaitPhase * Math.PI * 4);
                // The drawn frames already rise and fall, so this only adds a little softness.
                const bob = passing * strideAmplitude * height * (isDog ? 0.01 : 0.008);
                u.bob.value = bob;
                // Lean into the walk, a touch more while speeding up, back a little when stopping.
                const leanTarget = (isDog ? 0.02 : 0.045) * Math.min(1, pace) + THREE.MathUtils.clamp(accel, -6, 6) * 0.006;
                u.lean.value = stepSpring(leanSpring, leanTarget, dt);
                // The head rides slightly behind the body's rise and nods with the steps.
                const lagPhase = 0.5 - 0.5 * Math.cos((gaitPhase - 0.06) * Math.PI * 4);
                const headTargetX = -THREE.MathUtils.clamp(accel, -6, 6) * height * 0.004;
                u.headX.value = stepSpring(headSpring, headTargetX, dt);
                u.headY.value = (lagPhase - passing) * strideAmplitude * height * 0.012;
                // The coat hem swings with each stride and trails when the pace changes.
                const hemTarget = -THREE.MathUtils.clamp(accel, -6, 6) * 0.012
                    + Math.sin(gaitPhase * Math.PI * 4) * strideAmplitude * 0.012;
                u.hem.value = stepSpring(hemSpring, hemTarget, dt);
                // Standing still: an occasional, slow weight shift and a small glance.
                if (!walking && strideAmplitude < 0.05) {
                    const drift = Math.sin(time * 0.37 + idleSeed) * Math.sin(time * 0.13 + idleSeed * 2.1);
                    u.lean.value += drift * (isDog ? 0.004 : 0.008);
                    u.headX.value += Math.max(0, Math.sin(time * 0.21 + idleSeed)) ** 6 * height * (isDog ? 0.02 : 0.012);
                }
            }
            // A slow, calm breath (about 5 s per cycle).
            u.breathing.value = reducedMotion ? 0 : Math.sin(time * 1.25 + order) * 0.008;
            const wagging = state.animation === "wag" || state.animation === "happy";
            // The tail keeps a relaxed swing while trotting, in time with the steps.
            u.wag.value = !isDog || reducedMotion
                ? 0
                : walking
                    ? Math.sin(gaitPhase * Math.PI * 4) * 0.035
                    : Math.sin(time * (wagging ? 13 : 6)) * (wagging ? 0.10 : 0.027);
            if (tint !== undefined && tint !== null) u.tint.value.set(tint);

            const facingSign = state.facing < 0 ? -1 : 1;
            if (rimColor !== undefined && rimColor !== null) u.rimColor.value.set(rimColor);
            else u.rimColor.value.setHex(DEFAULT_RIM_COLOR);
            u.rimStrength.value = THREE.MathUtils.clamp(Number(rimStrength) || 0, 0, 1);
            u.rimDirX.value = THREE.MathUtils.clamp(rimDirX ?? -0.7, -1, 1) * facingSign;

            if (localLight?.color !== undefined && localLight.color !== null) {
                u.warmColor.value.set(localLight.color);
            } else {
                u.warmColor.value.setHex(DEFAULT_WARM_COLOR);
            }
            u.warmGlow.value = THREE.MathUtils.clamp(Number(localLight?.intensity) || 0, 0, 1.5);
            u.warmDirX.value = THREE.MathUtils.clamp(localLight?.dirX ?? 0, -1, 1) * facingSign;

            mesh.position.set(state.x, state.y, 0);
            mesh.scale.x = facingSign;
            const lift = Math.max(0, state.y - (state.groundY ?? 0));
            shadow.position.set(state.x, state.y - lift + 0.013, 0);
            shadow.scale.setScalar(1 + lift * 0.28);
            shadow.material.uniforms.opacity.value = 0.40 / (1 + lift * 2.8);
        },
        dispose() {
            geometry.dispose();
            material.dispose();
            shadow.geometry.dispose();
            shadow.material.dispose();
            mesh.removeFromParent();
            shadow.removeFromParent();
        },
    };
}

async function loadArtwork() {
    const loader = new THREE.TextureLoader();
    const artwork = { traveler: {}, dog: {} };
    const textures = [];
    const operations = Object.entries(poses).flatMap(([species, clips]) =>
        Object.entries(clips).map(async ([name, [height, anchor, columns = 1, rows = 1, frames = 0]]) => {
            const key = `${species}/${name}`;
            const path = `../assets/characters/${key}.webp`;
            const url = new URL(path, import.meta.url).href;
            let texture;
            try {
                texture = await loader.loadAsync(url);
            } catch (error) {
                if (optionalPoses.has(key)) return;
                throw new Error(`Could not load character art: ${path.slice(3)}`, { cause: error });
            }
            textures.push(texture);
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.wrapS = THREE.ClampToEdgeWrapping;
            texture.wrapT = THREE.ClampToEdgeWrapping;
            texture.generateMipmaps = false;
            texture.minFilter = THREE.LinearFilter;
            texture.magFilter = THREE.LinearFilter;
            const width = height * (texture.image.width / columns) / (texture.image.height / rows);
            artwork[species][name] = {
                texture,
                shape: new THREE.Vector3(width, height, anchor),
                grid: new THREE.Vector3(columns, rows, frames),
            };
        }),
    );
    const results = await Promise.allSettled(operations);
    const failed = results.find((result) => result.status === "rejected");
    if (failed) {
        for (const texture of textures) texture.dispose();
        throw failed.reason;
    }
    return { artwork, textures };
}

export async function createActors(scene) {
    const { artwork, textures } = await loadArtwork();
    const group = new THREE.Group();
    group.name = "Traveler and dog";
    scene.add(group);
    let travelerActor;
    let dogActor;
    let disposed = false;
    const dispose = () => {
        if (disposed) return;
        disposed = true;
        travelerActor?.dispose();
        dogActor?.dispose();
        for (const texture of textures) texture.dispose();
        textures.length = 0;
        group.clear();
        group.removeFromParent();
    };
    try {
        // The traveler draws over the dog, so her hand rests on his head while petting.
        travelerActor = makeActor(group, artwork.traveler, "traveler", 52);
        dogActor = makeActor(group, artwork.dog, "dog", 51);
    } catch (error) {
        dispose();
        throw error;
    }
    return {
        render({
            traveler,
            dog,
            time,
            mode,
            reducedMotion,
            tint,
            rimColor,
            rimStrength,
            rimDirX,
            travelerLight,
            dogLight,
        }) {
            if (disposed || !traveler || !dog) return;
            const shared = { time, mode, reducedMotion, tint, rimColor, rimStrength, rimDirX };
            travelerActor.render(traveler, { ...shared, localLight: travelerLight });
            dogActor.render(dog, { ...shared, localLight: dogLight });
        },
        dispose,
    };
}
