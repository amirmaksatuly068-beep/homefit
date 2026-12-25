/**
 * English texts of the exercise catalog (ids, numbers and safety data live in exercises.ts).
 * A unit test checks that every exercise has an entry here with the same number of steps and tips.
 */
export interface ExerciseText {
  name: string;
  description: string;
  steps: string[];
  tips?: string[];
}

export const EXERCISES_EN: Record<string, ExerciseText> = {
  // ───────────── KETTLEBELL ─────────────
  kb_swing: {
    name: 'Two-hand kettlebell swing',
    description: 'The basic ballistic exercise: a powerful hip extension, the arms only guide the kettlebell.',
    steps: [
      'Feet slightly wider than shoulders, kettlebell about 30 cm in front of your feet.',
      'Hinge forward with a straight back, grab the kettlebell and hike it between your legs.',
      'Snap your hips forward: the kettlebell rises to chest height driven by the hips.',
      'Let the kettlebell fall back and go straight into the next swing.',
    ],
    tips: ['Keep your back straight the whole time', 'Do not lift the kettlebell with your arms', 'Squeeze your glutes at the top'],
  },
  kb_swing_one_arm: {
    name: 'One-arm kettlebell swing',
    description: 'One-arm swings load the core (anti-rotation) and the grip harder.',
    steps: [
      'Hold the kettlebell in one hand, the other hand is free.',
      'Swing as with two hands, without letting your torso rotate.',
      'Do all reps, then switch hands.',
    ],
    tips: ['Keep the shoulder "in its pocket", do not let it follow the kettlebell'],
  },
  kb_deadlift: {
    name: 'Kettlebell deadlift',
    description: 'Teaches the straight-back hip hinge, the foundation for swings.',
    steps: [
      'Kettlebell between your feet, feet shoulder-width apart.',
      'Push your hips back, bend your knees slightly, grab the kettlebell.',
      'Stand up, extending hips and knees at the same time.',
      'Lower the kettlebell the same way.',
    ],
  },
  kb_goblet_squat: {
    name: 'Kettlebell goblet squat',
    description: 'A squat holding the kettlebell at your chest; teaches an upright torso.',
    steps: [
      'Hold the kettlebell by the horns at your chest, elbows down.',
      'Feet slightly wider than shoulders, toes slightly turned out.',
      'Squat until your thighs are parallel to the floor or lower.',
      'Stand up, pushing through the whole foot.',
    ],
    tips: ['Knees track over your toes', 'Keep your heels down'],
  },
  kb_press: {
    name: 'Standing one-arm kettlebell press',
    description: 'Strict overhead press from the rack position (kettlebell resting on the forearm).',
    steps: [
      'Clean the kettlebell to your chest: it rests on the forearm, fist by the chin.',
      'Brace your glutes and abs.',
      'Press the kettlebell up until the arm is fully straight.',
      'Lower it under control back to the rack.',
    ],
  },
  kb_clean: {
    name: 'Kettlebell clean',
    description: 'Bringing the kettlebell from a swing to the rack position without banging the forearm.',
    steps: [
      'Start like a one-arm swing.',
      'Keep the kettlebell close to your body, elbow tucked.',
      'At the end "punch" your hand through the handle so the kettlebell lands softly on the forearm.',
    ],
  },
  kb_snatch: {
    name: 'Kettlebell snatch',
    description: 'Lifting the kettlebell from the back swing straight overhead in one movement.',
    steps: [
      'Make a powerful one-arm back swing.',
      'Guide the kettlebell up close to your body.',
      'At the top punch your hand through and lock the kettlebell overhead.',
      'Drop the kettlebell into the back swing and repeat.',
    ],
  },
  kb_row: {
    name: 'Bent-over kettlebell row',
    description: 'One-arm row to the hip with the other hand supported on a knee or a chair.',
    steps: [
      'Support yourself with the free hand on a knee or a chair, back straight.',
      'Row the kettlebell to your hip, elbow moving along your body.',
      'Lower until the arm is fully straight.',
    ],
  },
  kb_turkish_getup: {
    name: 'Turkish get-up',
    description: 'Getting up from lying to standing with the kettlebell overhead.',
    steps: [
      'Lying on your back, press the kettlebell up, eyes on the kettlebell.',
      'Roll onto your elbow, then onto your hand.',
      'Lift your hips and sweep the leg back into a lunge.',
      'Stand up. Return to the start in reverse order.',
    ],
  },
  kb_lunge: {
    name: 'Kettlebell lunges',
    description: 'Reverse lunges with the kettlebell at your chest. Reps are per leg.',
    steps: [
      'Hold the kettlebell at your chest.',
      'Step back and lower your knee almost to the floor.',
      'Return, pushing off the front leg.',
    ],
  },
  kb_russian_twist: {
    name: 'Kettlebell Russian twist',
    description: 'Seated torso rotations holding a kettlebell.',
    steps: ['Sit down, lean back, feet on the floor.', 'Rotate your torso, touching the floor with the kettlebell on each side.'],
  },

  // ───────────── DUMBBELLS ─────────────
  db_floor_press: {
    name: 'Dumbbell floor press',
    description: 'Pressing on the floor: a safe home replacement for the bench press.',
    steps: [
      'Lie on your back, knees bent, dumbbells above your chest.',
      'Lower the dumbbells until your elbows touch the floor.',
      'Press up.',
    ],
  },
  db_shoulder_press: {
    name: 'Dumbbell shoulder press (seated/standing)',
    description: 'Pressing two dumbbells overhead.',
    steps: ['Dumbbells at your shoulders, palms forward.', 'Press up until your arms are straight.', 'Lower under control.'],
  },
  db_row: {
    name: 'Bent-over dumbbell row',
    description: 'One-arm supported row. Reps are per arm.',
    steps: ['Support yourself with one hand on a chair.', 'Row the dumbbell to your hip.', 'Lower until the arm is straight.'],
  },
  db_goblet_squat: {
    name: 'Dumbbell goblet squat',
    description: 'A squat holding a dumbbell vertically at your chest.',
    steps: ['Hold the dumbbell at your chest.', 'Squat to parallel.', 'Stand up.'],
  },
  db_rdl: {
    name: 'Dumbbell Romanian deadlift',
    description: 'A hinge with almost straight legs for the back of the thighs.',
    steps: [
      'Dumbbells in front of your thighs, knees slightly bent.',
      'Push your hips back, the dumbbells slide along your legs.',
      'Feel the stretch and come back up.',
    ],
  },
  db_lunge: {
    name: 'Dumbbell lunges',
    description: 'Lunges holding dumbbells. Reps are per leg.',
    steps: ['Dumbbells at your sides.', 'Step forward or back into a lunge.', 'Return.'],
  },
  db_bulgarian: {
    name: 'Bulgarian split squat',
    description: 'A one-leg squat with the back foot on a chair. Reps are per leg.',
    steps: ['Back foot on a chair.', 'Lower down on the front leg.', 'Stand up.'],
  },
  db_curl: {
    name: 'Dumbbell biceps curl',
    description: 'Curling the dumbbells up for the biceps.',
    steps: ['Arms along your body.', 'Curl up without swinging.', 'Lower slowly.'],
  },
  db_hammer_curl: {
    name: 'Dumbbell hammer curl',
    description: 'Curls with a neutral grip.',
    steps: ['Palms facing each other.', 'Curl up.', 'Lower.'],
  },
  db_lateral_raise: {
    name: 'Dumbbell lateral raise',
    description: 'Isolation for the side delts.',
    steps: ['Dumbbells at your sides.', 'Raise your arms to the sides up to shoulder height.', 'Lower slowly.'],
  },
  db_overhead_ext: {
    name: 'Overhead dumbbell triceps extension',
    description: 'Extending the arms with a dumbbell from behind the head.',
    steps: ['Hold one dumbbell with both hands overhead.', 'Lower it behind your head, elbows pointing up.', 'Extend your arms.'],
  },
  db_thruster: {
    name: 'Dumbbell thrusters',
    description: 'Squat + overhead press in one movement.',
    steps: ['Dumbbells at your shoulders.', 'Squat down.', 'As you stand up, press the dumbbells overhead.'],
  },
  db_renegade_row: {
    name: 'Renegade row',
    description: 'Alternating dumbbell rows from a plank.',
    steps: ['Plank on the dumbbells.', 'Row one dumbbell to your hip without rotating your hips.', 'Switch arms.'],
  },
  db_calf_raise: {
    name: 'Dumbbell calf raise',
    description: 'Calf muscles.',
    steps: ['Dumbbells in your hands.', 'Rise onto your toes.', 'Lower slowly.'],
  },

  // ───────────── PULL-UP BAR ─────────────
  bar_dead_hang: {
    name: 'Dead hang',
    description: 'Strengthens the grip and shoulders. The first step towards pull-ups.',
    steps: ['Grab the bar overhand at shoulder width.', 'Hang with your shoulders slightly engaged.', 'Hold for the set time.'],
  },
  bar_scap_pull: {
    name: 'Scapular pull-ups',
    description: 'From a hang, lift your body only by pulling the shoulder blades down and together.',
    steps: ['Hang with straight arms.', 'Pull your shoulder blades down and together; your body rises a little.', 'Return to the hang.'],
  },
  bar_negative_pullup: {
    name: 'Negative pull-ups',
    description: 'Jump to the top position and lower yourself slowly (3–5 s).',
    steps: ['Stand on a support with your chin over the bar.', 'Lower yourself slowly for 3–5 seconds.', 'Repeat.'],
  },
  bar_pullup: {
    name: 'Pull-ups',
    description: 'Classic overhand pull-ups.',
    steps: ['Hang with a grip slightly wider than shoulders.', 'Pull up until your chin is over the bar.', 'Lower to straight arms.'],
  },
  bar_chinup: {
    name: 'Chin-ups',
    description: 'Underhand grip at shoulder width: more biceps work.',
    steps: ['Grip with palms facing you.', 'Pull up until your chin is over the bar.', 'Lower.'],
  },
  bar_weighted_pullup: {
    name: 'Weighted pull-ups',
    description: 'Pull-ups with a kettlebell or dumbbell on a belt or between the legs.',
    steps: ['Secure the weight (belt or between your feet).', 'Pull up strictly, without swinging.'],
  },
  bar_hanging_knee_raise: {
    name: 'Hanging knee raise',
    description: 'Abs while hanging.',
    steps: ['Hang from the bar.', 'Raise your knees to your chest without swinging.', 'Lower slowly.'],
  },
  bar_toes_to_bar: {
    name: 'Toes to bar',
    description: 'Raising straight legs until they touch the bar.',
    steps: ['Hang.', 'Raise your straight legs to the bar.', 'Lower under control.'],
  },
  bar_l_hang: {
    name: 'Hanging L-sit',
    description: 'Holding straight legs parallel to the floor while hanging.',
    steps: ['Hang.', 'Raise your straight legs to parallel.', 'Hold.'],
  },
  bar_muscle_up_negative: {
    name: 'Negative muscle-up',
    description: 'From a support above the bar, slowly lower through the transition into a hang.',
    steps: ['Get into a support above the bar (from a step).', 'Slowly lower through the transition into a pull-up.', 'Lower into a hang.'],
  },
  bar_muscle_up: {
    name: 'Muscle-up',
    description: 'An explosive pull-up with a transition into a support above the bar.',
    steps: ['Explosive pull-up to chest height.', 'Turn your wrists over the bar.', 'Press up into the support.'],
  },

  // ───────────── DIP BARS ─────────────
  dip_support_hold: {
    name: 'Dip support hold',
    description: 'Holding yourself on straight arms: preparation for dips.',
    steps: ['Get into a support on straight arms.', 'Shoulders down, body straight.', 'Hold.'],
  },
  dip_negative: {
    name: 'Negative dips',
    description: 'Slow lowering (3–5 s) from the support.',
    steps: ['Support on straight arms.', 'Lower yourself for 3–5 seconds.', 'Step back up and repeat.'],
  },
  dip: {
    name: 'Dips',
    description: 'Classic parallel bar dips.',
    steps: ['Support on straight arms.', 'Lower until your elbows are at 90°.', 'Press yourself back up.'],
  },
  dip_weighted: {
    name: 'Weighted dips',
    description: 'With a kettlebell or dumbbell on a belt.',
    steps: ['Secure the weight.', 'Dip strictly down to 90°.'],
  },
  dip_knee_raise: {
    name: 'Knee raise on dip bars',
    description: 'Abs in a support on the dip bars.',
    steps: ['Support on the bars.', 'Pull your knees to your chest.', 'Lower.'],
  },

  // ───────────── BODYWEIGHT ─────────────
  bw_incline_pushup: {
    name: 'Incline push-ups',
    description: 'Push-ups with hands on a sofa or table: the easier version.',
    steps: [
      'Hands on the support slightly wider than shoulders.',
      'Body in a straight line.',
      'Lower your chest to the support and press up.',
    ],
  },
  bw_pushup: {
    name: 'Push-ups',
    description: 'Classic push-ups.',
    steps: ['Plank position, hands slightly wider than shoulders.', 'Lower your chest almost to the floor.', 'Press yourself up.'],
  },
  bw_diamond_pushup: {
    name: 'Close-grip push-ups',
    description: 'Hands close together: focus on the triceps.',
    steps: ['Hands together under your chest.', 'Lower down, elbows along your body.', 'Press up.'],
  },
  bw_archer_pushup: {
    name: 'Archer push-ups',
    description: 'Shifting your weight onto one arm while the other is straight to the side.',
    steps: ['Wide hand placement.', 'Lower towards one hand, the other arm straight.', 'Alternate sides.'],
  },
  bw_pike_pushup: {
    name: 'Pike push-ups',
    description: 'Hips high, lower your head to the floor: preparation for the handstand.',
    steps: ['Get into an "upside-down V".', 'Lower your head to the floor between your hands.', 'Press up.'],
  },
  bw_squat: {
    name: 'Squats',
    description: 'Bodyweight squats.',
    steps: ['Feet shoulder-width apart.', 'Squat to parallel.', 'Stand up.'],
  },
  bw_glute_bridge: {
    name: 'Glute bridge',
    description: 'Lifting the hips while lying on your back. Safe with most limitations.',
    steps: ['Lying on your back, knees bent.', 'Lift your hips, squeeze your glutes.', 'Lower.'],
  },
  bw_lunge: {
    name: 'Reverse lunges',
    description: 'Reverse lunges without weight. Reps are per leg.',
    steps: ['Step back.', 'Lower your knee towards the floor.', 'Return.'],
  },
  bw_pistol_assisted: {
    name: 'Assisted pistol squat',
    description: 'A one-leg squat holding on to a support.',
    steps: ['Hold on to a door frame.', 'Extend one leg forward.', 'Squat on the other leg and stand up.'],
  },
  bw_plank: {
    name: 'Plank',
    description: 'Holding a straight body on your forearms.',
    steps: ['Support on your forearms.', 'Body straight, glutes and abs tight.', 'Hold for the set time.'],
  },
  bw_side_plank: {
    name: 'Side plank',
    description: 'Holding on your side. Time is per side.',
    steps: ['Lie on your side, supported on your forearm.', 'Lift your hips into a straight line.', 'Hold.'],
  },
  bw_hollow_hold: {
    name: 'Hollow hold',
    description: 'The basic gymnastics position for the core.',
    steps: ['Lying on your back, lower back pressed into the floor.', 'Lift your shoulders and straight legs.', 'Hold.'],
  },
  bw_dead_bug: {
    name: 'Dead bug',
    description: 'A safe exercise for the deep core muscles.',
    steps: ['Lying on your back, arms and legs up.', 'Lower the opposite arm and leg.', 'Return and switch sides.'],
  },
  bw_burpee: {
    name: 'Burpees',
    description: 'Squat, plank, push-up, jump.',
    steps: ['Squat down, hands on the floor.', 'Jump back into a plank and do a push-up.', 'Jump back into the squat and jump up.'],
  },
  bw_mountain_climber: {
    name: 'Mountain climbers',
    description: 'Alternately pulling your knees to your chest in a plank.',
    steps: ['Plank position.', 'Quickly pull your knees to your chest, one after the other.'],
  },
  bw_australian_row: {
    name: 'Australian pull-ups (inverted row)',
    description: 'Pulling yourself to a low bar (or a table) from a reclined position.',
    steps: ['Bar at waist height.', 'Body straight, heels on the floor.', 'Pull your chest to the bar.'],
  },
};

export const WARMUP_GENERAL_EN = [
  'Joint circles: neck, shoulders, elbows, wrists, hips, knees, ankles — 1 min',
  'High-knee marching in place — 1 min',
  'Bodyweight squats — 10 reps',
  'Arm swings and "cat-cow" — 1 min',
];

export const RECOVERY_ROUTINE_EN = [
  'Belly breathing lying down — 2 min',
  '"Cat-cow" — 10 reps',
  "Child's pose — 1 min",
  'Hamstring stretch — 30 s per leg',
  'Gentle chest stretch against a wall — 30 s',
  'Easy walk for 15–20 minutes',
];
