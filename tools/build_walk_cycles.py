"""Build distance-driven walk atlases from the game's original illustrated walk poses.

Requires Pillow. The generated atlases are checked in and require no build at runtime.
Landmarks are pixel coordinates on the source WebPs, measured from the top left.
"""

from math import acos, atan2, cos, degrees, hypot, pi, radians, sin
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent / "assets" / "characters"
FRAMES = 16
COLUMNS = 4

# Dog limb definitions (unchanged).
DOG = [
    ([(96, 176), (145, 176), (134, 204), (121, 230), (157, 276), (102, 280), (86, 236)], 179, 128, 80, 0.50),
    ([(198, 178), (232, 185), (223, 222), (201, 248), (201, 270), (164, 277), (164, 244), (193, 216)], 188, 182, 235, 0.75),
    ([(51, 158), (101, 166), (92, 197), (67, 218), (43, 235), (30, 250), (36, 280), (0, 283), (0, 246), (21, 207)], 160, 17, 70, 0),
    ([(231, 164), (270, 163), (277, 215), (328, 267), (323, 280), (277, 280), (246, 233), (223, 206)], 170, 306, 247, 0.25),
]

TORSO = {
    "traveler": [(0, 0), (324, 0), (324, 333), (225, 333), (225, 342),
                 (187, 353), (153, 358), (113, 354), (83, 346), (0, 344)],
    "dog": [(0, 0), (359, 0), (359, 181), (274, 187), (247, 200),
            (216, 197), (174, 196), (132, 188), (109, 181), (86, 184),
            (56, 186), (39, 174), (0, 162)],
}


def smoothstep(value):
    value = max(0.0, min(1.0, value))
    return value * value * (3.0 - 2.0 * value)


def lerp(a, b, t):
    return a + (b - a) * t


def split_pose(pose, limbs, body):
    remaining = pose.getchannel("A")
    layers = []
    for polygon, *_ in limbs:
        mask = Image.new("L", pose.size)
        ImageDraw.Draw(mask).polygon(polygon, fill=255)
        limb = pose.copy()
        limb.putalpha(ImageChops.multiply(remaining, mask))
        remaining = ImageChops.subtract(remaining, mask)
        layers.append(limb)
    torso = pose.copy()
    body_mask = Image.new("L", pose.size)
    ImageDraw.Draw(body_mask).polygon(body, fill=255)
    torso.putalpha(ImageChops.multiply(pose.getchannel("A"), body_mask))
    return torso, layers


def animate_limb(limb, join, sole, old_x, neutral_x, phase, reach, lift, hip_shift):
    if phase < 0.5:
        forward = 1 - 4 * phase
        raised = 0
    else:
        swing = (phase - 0.5) * 2
        forward = 2 * smoothstep(swing) - 1
        raised = sin(pi * swing)
    delta_x = neutral_x + reach * forward - old_x
    bottom = limb.getchannel("A").point(lambda a: 255 if a >= 100 else 0).getbbox()[3] - 1
    delta_y = sole - bottom - raised * lift

    width, height = limb.size
    strips = []
    ankle = bottom - (18 if height > 350 else 10)
    for y in range(height):
        weight = smoothstep((y - join) / (ankle - join))
        bend = sin(pi * weight) * raised * reach * 0.11
        strips.append((y + weight * delta_y, (1 - weight) * hip_shift + weight * delta_x - bend))

    mesh = []
    for y, ((top, shift), (bottom, next_shift)) in enumerate(zip(strips, strips[1:])):
        row = round(top)
        if round(bottom) == row:
            continue
        mesh.append(((0, row, width, round(bottom)),
                     (-shift, y, -next_shift, y + 1, width - next_shift, y + 1, width - shift, y)))
    return limb.transform(limb.size, Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)


def extract_masked(image, polygon, circles=(), blur=0.0):
    mask = Image.new("L", image.size, 0)
    draw = ImageDraw.Draw(mask)
    if polygon:
        draw.polygon(polygon, fill=255)
    for cx, cy, r in circles:
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)
    if blur > 0:
        mask = mask.filter(ImageFilter.GaussianBlur(blur))
    out = image.copy()
    out.putalpha(ImageChops.multiply(image.getchannel("A"), mask))
    return out


def make_centered_piece(image, pivot, base_angle_deg, canvas_size=260):
    """Center piece on pivot and rotate by base_angle_deg (CCW positive) to neutral 0 deg."""
    cx = canvas_size // 2
    cy = canvas_size // 2
    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    px, py = pivot
    canvas.alpha_composite(image, (round(cx - px), round(cy - py)))
    return canvas.rotate(base_angle_deg, resample=Image.Resampling.BICUBIC, center=(cx, cy))


def paste_rotated_piece(target, piece, dst_pivot, angle_deg):
    """Rotate a centered piece around its center by angle_deg (CCW positive) and composite at dst_pivot."""
    cx = piece.width // 2
    cy = piece.height // 2
    rotated = piece.rotate(angle_deg, resample=Image.Resampling.BICUBIC, center=(cx, cy))
    tx = round(dst_pivot[0] - cx)
    ty = round(dst_pivot[1] - cy)
    target.alpha_composite(rotated, (tx, ty))


def solve_two_bone_ik(hip, ankle, l1, l2):
    """Solve 2-bone IK in screen coords (Y down, facing right) with knee bending forward (+X)."""
    hx, hy = hip
    ax, ay = ankle
    dx = ax - hx
    dy = ay - hy
    dist = hypot(dx, dy)
    max_reach = l1 + l2 - 0.4
    min_reach = abs(l1 - l2) + 1.0
    if dist > max_reach:
        scale = max_reach / dist
        dx *= scale
        dy *= scale
        dist = max_reach
        ax = hx + dx
        ay = hy + dy
    elif dist < min_reach:
        dist = min_reach

    cos_a = max(-1.0, min(1.0, (l1 * l1 + dist * dist - l2 * l2) / (2.0 * l1 * dist)))
    angle_a = acos(cos_a)
    base_angle = atan2(dy, dx)
    # Screen Y down, facing right (+X): subtracting angle_a bends the knee forward (+X).
    knee_angle = base_angle - angle_a
    kx = hx + l1 * cos(knee_angle)
    ky = hy + l1 * sin(knee_angle)
    return (kx, ky), (ax, ay)


def foot_kinematics(phase, neutral_x, sole_y, reach, lift):
    """Return (foot_x, sole_bottom_y, foot_angle_ccw_deg) for a natural human walk.

    foot_angle_ccw_deg > 0 tilts toe UP (heel strike); < 0 tilts toe DOWN (push-off).
    """
    if phase < 0.5:
        # Stance: constant linear backward glide so the planted boot never slides.
        s = phase / 0.5
        foot_x = neutral_x + reach * (1.0 - 2.0 * s)
        foot_y = sole_y
        if s < 0.14:
            t = smoothstep(s / 0.14)
            foot_angle = lerp(10.0, 0.0, t)
        elif s < 0.78:
            foot_angle = 0.0
        else:
            t = smoothstep((s - 0.78) / 0.22)
            foot_angle = lerp(0.0, -14.0, t)
    else:
        # Swing: smooth forward arc with modest ground clearance.
        s = (phase - 0.5) / 0.5
        foot_x = neutral_x + reach * (2.0 * smoothstep(s) - 1.0)
        foot_y = sole_y - lift * (sin(pi * s) ** 1.15)
        if s < 0.45:
            t = smoothstep(s / 0.45)
            foot_angle = lerp(-14.0, -4.0, t)
        else:
            t = smoothstep((s - 0.45) / 0.55)
            foot_angle = lerp(-4.0, 10.0, t)
    return foot_x, foot_y, foot_angle


def darken_rgba(image, factor):
    rgb = ImageEnhance.Brightness(image.convert("RGB")).enhance(factor)
    out = rgb.convert("RGBA")
    out.putalpha(image.getchannel("A"))
    return out


def build_clean_traveler_torso_and_arms(pose, padding):
    """Separate near & far arms from walk.webp and cleanly inpaint the coat behind the near arm."""
    w, h = pose.size

    # 1. Extract FAR ARM (front-reaching arm emerging from behind coat right edge x >= 196).
    far_arm_raw = extract_masked(
        pose,
        [(194, 152), (218, 164), (276, 240), (274, 278), (242, 278), (194, 214)],
        blur=0.8,
    )
    # Extend upper far sleeve back toward shoulder (166, 134) so swinging backward never leaves a gap.
    far_arm_ext = Image.new("RGBA", pose.size, (0, 0, 0, 0))
    far_patch = far_arm_raw.crop((194, 162, 224, 206))
    far_arm_ext.alpha_composite(far_patch, (176, 140))
    far_arm_ext.alpha_composite(far_patch, (162, 126))
    far_arm_ext.alpha_composite(far_arm_raw, (0, 0))
    # Raw far arm axis: shoulder (166, 134) -> wrist (232, 224) => atan2(66, 90) = +36.3 deg CCW.
    # Rotate -36.3 deg (CW) so far arm hangs straight down (0 deg).
    far_arm_piece = make_centered_piece(far_arm_ext, (166, 134), base_angle_deg=-36.3, canvas_size=340)
    far_arm_piece = darken_rgba(far_arm_piece, 0.90)

    # 2. Extract NEAR ARM (back-swinging arm in front of coat, shoulder at (146, 134)).
    near_arm_raw = extract_masked(
        pose,
        [
            (126, 128), (162, 128), (160, 168), (144, 214), (129, 250),
            (114, 254), (112, 276), (92, 294), (74, 280), (80, 252),
            (84, 238), (98, 216), (112, 174),
        ],
        circles=[(146, 134, 18)],
        blur=0.9,
    )
    # Raw near arm axis: shoulder (146, 134) -> cuff (106, 240) => atan2(-40, 106) = -20.7 deg CCW.
    # Rotate +20.7 deg (CCW) so near arm hangs straight down (0 deg).
    near_arm_piece = make_centered_piece(near_arm_raw, (146, 134), base_angle_deg=+20.7, canvas_size=340)

    # 3. Build clean ARM-FREE TORSO from walk.webp:
    #    a) Keep head, backpack, coat torso (above legs) minus far arm protrusion and minus near hand/cuff overhang.
    torso_base = extract_masked(pose, TORSO["traveler"])

    #    b) Erase far arm sticking out beyond the front coat edge (x >= 198, y in [154..280]).
    erase_mask = Image.new("L", pose.size, 255)
    edraw = ImageDraw.Draw(erase_mask)
    edraw.polygon([(198, 154), (284, 154), (284, 286), (206, 286), (199, 244), (198, 200)], fill=0)
    #    c) Erase near arm cuff & hand overhanging outside the coat back edge, following the
    #       smooth diagonal back flare of the coat from backpack bottom (106, 224) to hem (62, 310).
    edraw.polygon([
        (60, 222), (110, 222), (114, 232), (105, 256), (92, 286), (76, 304), (60, 304),
    ], fill=0)
    erase_mask = erase_mask.filter(ImageFilter.GaussianBlur(0.8))
    torso_clean = torso_base.copy()
    torso_clean.putalpha(ImageChops.multiply(torso_base.getchannel("A"), erase_mask))

    #    d) Inpaint the mustard coat where the near sleeve & fingers overlapped the torso using a clean
    #       plain mustard fabric swatch from the lower skirt (feathered softly, no seams or duplicate buttons).
    swatch = torso_clean.crop((128, 274, 180, 326))
    swatch_mid = darken_rgba(swatch, 0.90)
    swatch_dark = darken_rgba(swatch, 0.80)
    coat_patch = Image.new("RGBA", pose.size, (0, 0, 0, 0))
    for py in range(132, 308, 36):
        coat_patch.alpha_composite(swatch_dark, (82, py))
        coat_patch.alpha_composite(swatch_mid, (116, py))

    inpaint_mask = Image.new("L", pose.size, 0)
    idraw = ImageDraw.Draw(inpaint_mask)
    idraw.polygon([
        (124, 142), (158, 142), (154, 184), (140, 232),
        (126, 274), (104, 298), (78, 300), (96, 260), (112, 220), (118, 182),
    ], fill=255)
    inpaint_mask = inpaint_mask.filter(ImageFilter.GaussianBlur(4.0))
    inpaint_mask = ImageChops.multiply(inpaint_mask, torso_clean.getchannel("A"))
    torso_clean = Image.composite(coat_patch, torso_clean, inpaint_mask)

    # Pad torso to 374x505 frame size.
    padded_torso = Image.new("RGBA", (w + 2 * padding, h), (0, 0, 0, 0))
    padded_torso.alpha_composite(torso_clean, (padding, 0))
    return padded_torso, near_arm_piece, far_arm_piece


def build_traveler(reach=62, lift=22):
    """Build traveler 16-frame gait atlas using rigid 2-bone IK legs + contralateral swinging arms."""
    directory = ROOT / "traveler"
    pose = Image.open(directory / "walk.webp").convert("RGBA")

    padding = 25
    torso, near_arm_piece, far_arm_piece = build_clean_traveler_torso_and_arms(pose, padding)
    width, height = torso.size

    # Front leg landmarks on walk.webp (324x505):
    #   Hip (under coat): (194, 336)
    #   Knee:             (209, 386)
    #   Ankle (inside boot): (246, 464)
    #   Shin + boot shaft runs continuously from knee (209, 386) to ankle (246, 464) at +24.8 deg CCW.
    #   Lower boot foot (heel + vamp + toe + sole) sits below ankle (246, 464), tilted +23 deg CCW.

    # 1. Thigh: olive trousers from hip to rounded knee cap (extended up under coat so hip never gaps).
    thigh_base = extract_masked(pose, [(174, 334), (228, 334), (232, 388), (186, 390)],
                                circles=[(209, 386, 22)], blur=1.2)
    thigh_ext = Image.new("RGBA", pose.size, (0, 0, 0, 0))
    strip = thigh_base.crop((174, 344, 228, 368))
    thigh_ext.alpha_composite(strip, (169, 308))
    thigh_ext.alpha_composite(strip, (171, 326))
    thigh_ext.alpha_composite(thigh_base, (0, 0))
    thigh_piece = make_centered_piece(thigh_ext, (194, 336), base_angle_deg=-16.5, canvas_size=260)

    # 2. Shin + Boot Shaft: ONE continuous rigid piece from rounded knee to tucked ankle!
    shin_shaft_raw = extract_masked(
        pose,
        [(188, 384), (232, 382), (264, 456), (228, 464)],
        circles=[(209, 386, 20), (247, 458, 15)],
        blur=0.9,
    )
    shin_piece = make_centered_piece(shin_shaft_raw, (209, 386), base_angle_deg=-24.8, canvas_size=260)

    # 3. Boot Foot: lower heel + instep + toe + sole ONLY (masked below ankle with tucked circle).
    foot_raw = extract_masked(
        pose,
        [(228, 458), (266, 444), (324, 438), (324, 505), (228, 505)],
        circles=[(247, 462, 16)],
        blur=0.8,
    )
    boot_piece = make_centered_piece(foot_raw, (246, 464), base_angle_deg=-23.0, canvas_size=260)

    # Measure exact vertical distance from ankle center to flat boot sole bottom.
    boot_bbox = boot_piece.getchannel("A").point(lambda a: 255 if a >= 100 else 0).getbbox()
    ankle_to_sole = boot_bbox[3] - 1 - (boot_piece.height // 2)

    # Slightly darker far (back) leg for clear depth separation.
    back_thigh = darken_rgba(thigh_piece, 0.80)
    back_shin = darken_rgba(shin_piece, 0.80)
    back_boot = darken_rgba(boot_piece, 0.82)

    # Skeleton geometry in padded frame coordinates (374x505).
    sole_y = 497.0  # 7px clean transparent bottom margin.
    l1 = 74.0       # Hip to knee.
    l2 = 79.0       # Knee to ankle (total 153px -> graceful upright stance leg at mid-stance).

    legs = [
        (0.50, 152 + padding, 157 + padding, (back_thigh, back_shin, back_boot)),
        (0.00, 162 + padding, 163 + padding, (thigh_piece, shin_piece, boot_piece)),
    ]

    near_shoulder_x = 146.0 + padding
    near_shoulder_y = 134.0
    far_shoulder_x = 166.0 + padding
    far_shoulder_y = 136.0

    sheet = Image.new("RGBA", (width * COLUMNS, height * (FRAMES // COLUMNS)))

    for index in range(FRAMES):
        phase = index / FRAMES
        frame = Image.new("RGBA", torso.size)

        # Natural downward hip drop at wide-stride contact (phase 0/0.5 -> +3px),
        # rising back to neutral (0px) at upright mid-stance (phase 0.25/0.75).
        bob = 3.0 * (0.5 + 0.5 * cos(4.0 * pi * phase))
        hip_y = 315.0 + bob

        # 1. Back & front legs
        for offset, hip_x, neutral_x, (t_piece, s_piece, b_piece) in legs:
            leg_phase = (phase + offset) % 1.0
            foot_x, foot_y, foot_angle = foot_kinematics(leg_phase, neutral_x, sole_y, reach, lift)

            rad = radians(foot_angle)
            extra_lift = abs(sin(rad)) * (23.0 if foot_angle < 0 else 4.0)
            ankle_x = foot_x - 10.0 + sin(rad) * ankle_to_sole * 0.45
            ankle_y = foot_y - ankle_to_sole - extra_lift

            knee, ankle = solve_two_bone_ik((hip_x, hip_y), (ankle_x, ankle_y), l1, l2)

            thigh_angle = degrees(atan2(knee[0] - hip_x, knee[1] - hip_y))
            shin_angle = degrees(atan2(ankle[0] - knee[0], ankle[1] - knee[1]))

            paste_rotated_piece(frame, t_piece, (hip_x, hip_y), thigh_angle)
            paste_rotated_piece(frame, s_piece, knee, shin_angle)
            paste_rotated_piece(frame, b_piece, ankle, foot_angle)

        # 2. Far arm (behind torso): contralateral to far leg -> swings forward at phase 0, back at phase 0.5.
        arm_wave = cos(2.0 * pi * phase)
        far_arm_angle = 26.0 * arm_wave + 4.0  # Ranges +30 deg forward to -22 deg back.
        paste_rotated_piece(frame, far_arm_piece, (far_shoulder_x, far_shoulder_y + bob), far_arm_angle)

        # 3. Clean arm-free torso (coat, backpack, head)
        frame.alpha_composite(torso, (0, round(bob)))

        # 4. Near arm (in front of torso): contralateral to near leg -> swings back at phase 0, forward at phase 0.5.
        near_arm_angle = -26.0 * arm_wave + 5.0  # Ranges -21 deg back to +31 deg forward.
        paste_rotated_piece(frame, near_arm_piece, (near_shoulder_x, near_shoulder_y + bob), near_arm_angle)

        sheet.alpha_composite(frame, ((index % COLUMNS) * width, (index // COLUMNS) * height))

    sheet.save(directory / "gait.webp", quality=94, method=6)
    print(f"traveler: {sheet.size}, {FRAMES} frames at {width} × {height} (reach={reach}, lift={lift})")


def build_dog(reach=48, lift=29):
    directory = ROOT / "dog"
    pose = Image.open(directory / "walk.webp").convert("RGBA")
    padding = 25
    padded = Image.new("RGBA", (pose.width + 2 * padding, pose.height))
    padded.alpha_composite(pose, (padding, 0))
    shifted_limbs = [
        ([(x + padding, y) for x, y in mask], join, old_x + padding, neutral_x + padding, phase)
        for mask, join, old_x, neutral_x, phase in DOG
    ]
    torso, layers = split_pose(padded, shifted_limbs, [(x + padding, y) for x, y in TORSO["dog"]])
    width, height = torso.size
    sole = pose.getchannel("A").point(lambda a: 255 if a >= 100 else 0).getbbox()[3] - 1
    sheet = Image.new("RGBA", (width * COLUMNS, height * (FRAMES // COLUMNS)))

    for index in range(FRAMES):
        phase = index / FRAMES
        frame = Image.new("RGBA", torso.size)
        for limb, (_, join, old_x, neutral_x, offset) in zip(layers, shifted_limbs):
            frame.alpha_composite(animate_limb(limb, join, sole, old_x, neutral_x,
                                               (phase + offset) % 1, reach, lift, 0))
        frame.alpha_composite(torso)
        sheet.alpha_composite(frame, ((index % COLUMNS) * width, (index // COLUMNS) * height))
    sheet.save(directory / "gait.webp", quality=94, method=6)
    print(f"dog: {sheet.size}, {FRAMES} frames at {width} × {height}")


if __name__ == "__main__":
    build_traveler(reach=62, lift=22)
    build_dog(reach=48, lift=29)
