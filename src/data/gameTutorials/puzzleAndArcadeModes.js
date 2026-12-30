export const PUZZLE_AND_ARCADE_TUTORIALS = {
  pokegrid: {
    id: 'pokegrid',
    route: 'pokegrid',
    title: 'PokéGrid — 3×3 Pokémon Logic Matrix & Battle',
    summary: {
      objective: 'Fill all 9 cells of a 3×3 grid by naming a Pokémon that matches BOTH its row condition and column condition.',
      winCondition: 'Complete all 9/9 squares within your guess budget (Immaculate Clear!) or outscore your rival in Normal / Long Battle modes.',
      rewards: 'Awards PokéCoins, Trainer XP, Daily Streak badges, and lower Rarity Scores for creative deep-cut picks.',
      avoidMistake: 'You cannot reuse the same Pokémon twice in one grid — check if a dual-type Pokémon is better saved for a harder intersection!',
    },
    steps: [
      {
        id: 'intro',
        shortLabel: 'Intro',
        phaseLabel: 'INTRODUCTION',
        title: 'Solve the 3×3 Pokémon Intersection Puzzle',
        callout: 'Daily Matrix • Endless • Normal & Long Battle',
        image: '/images/card-pokegrid.jpg',
        pokemonSprites: [{ id: 130, name: 'Gyarados' }, { id: 6, name: 'Charizard' }],
        description:
          'Each row and column shows a Pokémon trait — like Fire Type, Gen 1, Flying Type, or Legendary. Click any cell and type a Pokémon from memory that satisfies BOTH clues at once!',
        flowDiagram: ['Click an Empty Grid Cell', 'Read Row + Column Clues', 'Type & Submit a Matching Pokémon', 'Complete All 9 Cells!'],
      },
      {
        id: 'screen',
        shortLabel: 'Screen',
        phaseLabel: 'UNDERSTAND THE SCREEN',
        title: 'Matrix Headers, Strikes & Mode Switcher',
        callout: 'Think & Recall Mode',
        image: '/images/card-pokegrid.jpg',
        description:
          'Top row headers show Column rules; left side headers show Row rules. Your remaining guesses, Rarity Score, and Daily Streak sit above the grid alongside Daily, Endless Practice, Normal Battle, and Long Battle modes.',
        highlights: [
          { label: 'Row & Column Headers', detail: 'Every cell needs a Pokémon matching BOTH its left row badge and top column badge.', badge: 'Logic Clues' },
          { label: 'Recall Search Input', detail: 'Type the Pokémon name yourself to test real Pokédex knowledge (no free auto-answers!).', badge: 'Real Challenge' },
          { label: 'Rarity Score', detail: 'Less-commonly guessed valid Pokémon earn a lower, rarer score!', badge: 'Pro Metric' },
          { label: 'Normal & Long Battle', detail: 'Compete head-to-head against PokéBot or Online Friends across multi-round grids.', badge: 'Battle Modes' },
        ],
      },
      {
        id: 'first-move',
        shortLabel: 'First Move',
        phaseLabel: 'PLAY YOUR FIRST MOVE',
        title: 'Lock Your First Matching Cell',
        callout: 'Example Intersection',
        image: '/images/card-pokegrid.jpg',
        description:
          'Tap the easiest intersection first (such as Fire + Flying). Type "Charizard" (or "Moltres" for extra rarity!) and submit. Correct answers light up green with live rarity %!',
        example: {
          heading: 'Row: Water · Column: Flying',
          body: 'Gyarados, Mantine, Pelipper, and Cramorant all satisfy BOTH Water and Flying! Picking Mantine earns a rarer score than Gyarados.',
          result: 'Correct cell filled + streak preserved!',
        },
      },
      {
        id: 'rules',
        shortLabel: 'Rules',
        phaseLabel: 'UNDERSTAND THE RULES',
        title: 'No Duplicates, Strikes & Inspect Solutions',
        callout: 'Key Rules',
        image: '/images/card-pokegrid.jpg',
        description:
          'You get 9 guesses (or limited strikes depending on mode) and cannot repeat a Pokémon across two cells. After finishing (or giving up), click "Inspect Solutions" to see every valid Pokémon for each cell!',
      },
      {
        id: 'winning',
        shortLabel: 'Win & Rewards',
        phaseLabel: 'WINNING AND REWARDS',
        title: 'Immaculate Clears & Battle Progression',
        callout: 'Coins, XP & Daily Streaks',
        image: '/images/card-pokegrid.jpg',
        description:
          'Solve 9/9 without misses for an Immaculate Clear bonus, build your Daily Streak, or beat Normal Battle to advance into Long Battle for bigger PokéCoin & XP payouts.',
      },
      {
        id: 'ready',
        shortLabel: 'Ready',
        phaseLabel: 'READY TO PLAY',
        title: 'Ready to Master the Matrix!',
        callout: 'Test Your Pokédex IQ',
        image: '/images/card-pokegrid.jpg',
        description: 'Pick Daily Matrix, Endless Practice, or Battle Mode and start solving!',
        showSummary: true,
      },
    ],
  },

  scale: {
    id: 'scale',
    route: 'scale',
    title: 'Pokémon Scale — Mystery Heat Deduction',
    summary: {
      objective: 'Discover the hidden Mystery Pokémon by comparing types, generation, height, weight, and stats against every guess.',
      winCondition: 'Guess the exact Mystery Pokémon in as few attempts as possible (or beat your rival’s guess count in Online / Local Duel).',
      rewards: 'Awards Trainer XP, Solo Win Streaks, and Mystery Sleuth mission completions.',
      avoidMistake: 'Do not guess randomly — use the Heat % score and ↑ Higher / ↓ Lower arrows to narrow Generation and Stats in half every turn!',
    },
    steps: [
      {
        id: 'intro',
        shortLabel: 'Intro',
        phaseLabel: 'INTRODUCTION',
        title: 'Hunt Down the Hidden Mystery Pokémon!',
        callout: 'Heat Score • Stat Arrows • Solo & 1v1',
        image: '/images/card-pokemon-scale.jpg',
        pokemonSprites: [{ id: 143, name: 'Snorlax' }, { id: 25, name: 'Pikachu' }],
        description:
          'Pokémon Scale hides a secret Pokémon. Every guess you submit immediately updates your Guess History with a Heat % score (0–100%) and exact Green/Yellow/Arrow clues!',
        flowDiagram: ['Pick Solo or 1v1 Mode', 'Type Any Pokémon Guess', 'Read Heat % & ↑↓ Arrows', 'Pinpoint the Mystery Pokémon!'],
      },
      {
        id: 'screen',
        shortLabel: 'Screen',
        phaseLabel: 'UNDERSTAND THE SCREEN',
        title: 'Heat Meter, Clue Columns & Instant Sorting',
        callout: 'Live Reactive History',
        image: '/images/bg-pokemon-scale.jpg',
        description:
          'Your guess history updates instantly on submission and can be sorted by Newest, Highest Heat, or Attempt # so your hottest clues always stay on top.',
        highlights: [
          { label: 'Heat % Thermometer', detail: 'Closer matches glow warmer orange/red; 100% means you found it!', badge: 'Proximity Guide' },
          { label: 'Green / Yellow / Gray Chips', detail: 'Green = Exact Match, Yellow = Partial Match (e.g. swapped type), Gray = No Match.', badge: 'Trait Clues' },
          { label: '↑ Higher / ↓ Lower Arrows', detail: 'Shows whether the target’s Generation, Height, Weight, or BST is higher or lower.', badge: 'Numeric Clues' },
          { label: 'Sort: Newest / Highest Heat / Attempt #', detail: 'Instantly reorders your guesses to compare your closest candidates.', badge: 'Quick Sort' },
        ],
      },
      {
        id: 'first-move',
        shortLabel: 'First Move',
        phaseLabel: 'PLAY YOUR FIRST MOVE',
        title: 'Start With a Mid-Range Anchor Guess',
        callout: 'Smart Opening',
        image: '/images/card-pokemon-scale.jpg',
        description:
          'Submit a well-known middle-generation dual-type Pokémon (like Lucario or Gardevoir) on Guess #1 to immediately split the Pokédex in half by Generation and Base Stat Total!',
        example: {
          heading: 'Narrowing Down Fast',
          body: 'Guess #1 Lucario (Gen 4, BST 525) shows: Gen ↓ (Gen 1–3), BST ↑ (526+), Type1 Gray. Now you know it is a Gen 1–3 powerhouse with 530+ BST!',
          result: 'Most players solve in 4–6 smart guesses!',
        },
      },
      {
        id: 'rules',
        shortLabel: 'Rules',
        phaseLabel: 'UNDERSTAND THE RULES',
        title: 'Custom Pools & Multiplayer Duels',
        callout: 'Solo, Pass & Play & Online 1v1',
        image: '/images/bg-pokemon-scale.jpg',
        description:
          'Customize allowed Generations, Legendary filters, and active clue attributes in setup — or challenge a friend online to see who cracks the same Mystery Pokémon in fewer guesses!',
      },
      {
        id: 'winning',
        shortLabel: 'Win & Rewards',
        phaseLabel: 'WINNING AND REWARDS',
        title: 'Crack the Mystery & Build Your Streak',
        callout: 'Trainer XP & Daily Missions',
        image: '/images/card-pokemon-scale.jpg',
        description:
          'Solving before your attempt limit runs out builds your Solo Scale Streak, counts toward Mystery Sleuth missions, and grants Trainer XP.',
      },
      {
        id: 'ready',
        shortLabel: 'Ready',
        phaseLabel: 'READY TO PLAY',
        title: 'Start Guessing Now!',
        callout: 'Ready to Deduce',
        image: '/images/card-pokemon-scale.jpg',
        description: 'Enter your first guess and follow the Heat meter to the Mystery Pokémon!',
        showSummary: true,
      },
    ],
  },

  pokequiz: {
    id: 'pokequiz',
    route: 'pokequiz',
    title: 'PokéQuiz — Who’s That Pokémon? Arcade',
    summary: {
      objective: 'Identify zoomed Pokémon silhouettes before the 15-second stopwatch runs out to rack up speed points and streak multipliers.',
      winCondition: 'Maximize score across 10 Blitz rounds, survive Endless Streak with 3 hearts, or outscore up to 4 friends in Party Race!',
      rewards: 'Awards PokéCoins (+150+ per Blitz / +10 per Endless streak), Trainer XP, and Global Quiz Leaderboard ranking.',
      avoidMistake: 'Hints cost bonus points — only click Reveal Clue when you are genuinely unsure so your speed multiplier stays high!',
    },
    steps: [
      {
        id: 'intro',
        shortLabel: 'Intro',
        phaseLabel: 'INTRODUCTION',
        title: 'Who’s That Pokémon? High-Speed Arcade!',
        callout: 'Blitz • Endless Streak • 4P Party Race',
        image: '/images/card-pokequiz.jpg',
        pokemonSprites: [{ id: 25, name: 'Pikachu' }, { id: 150, name: 'Mewtwo' }],
        description:
          'Test your trainer instincts! Identify shadowed silhouettes under a 15-second clock, stack streak multipliers, or race up to 4 friends live in a shared room.',
        flowDiagram: ['Choose Blitz, Endless, or Party Race', 'Study Silhouette Quickly', 'Tap Correct Name Before 0s', 'Stack Streaks for Coins!'],
      },
      {
        id: 'screen',
        shortLabel: 'Screen',
        phaseLabel: 'UNDERSTAND THE SCREEN',
        title: 'Three Distinct Arcade Modes',
        callout: 'Pick Your Pace',
        image: '/images/pokequiz-blitz-banner.jpg',
        description:
          'Your top bar tracks Best Score, Best Streak, and Total Solved. Pick from 3 arcade cards right on the landing stage:',
        highlights: [
          { label: 'Silhouette Blitz (10 Rounds)', detail: '15 seconds per round. Fast answers + zero hints give maximum speed score.', badge: 'Solo Sprint' },
          { label: 'Endless Streak (3 Hearts)', detail: 'Keep guessing until 3 mistakes. Reach streak 10+ to unlock Silhouette Savant!', badge: 'Survival' },
          { label: 'Live Party Race (2–4 Players)', detail: 'Host or join with an invite code and race friends on identical silhouettes!', badge: 'Multiplayer' },
          { label: 'Progressive Clue Button', detail: 'Stuck? Reveal Type, Generation, or First Letter clues for a small score trade-off.', badge: 'Lifeline' },
        ],
      },
      {
        id: 'first-move',
        shortLabel: 'First Move',
        phaseLabel: 'PLAY YOUR FIRST MOVE',
        title: 'Beat the 15-Second Clock!',
        callout: 'Speed = Multiplier',
        image: '/images/pokequiz-endless-banner.jpg',
        description:
          'Click "Play 10-Round Blitz", examine the dark silhouette’s ears, tail, or wings, and click the matching choice out of 4 options as fast as possible!',
        example: {
          heading: 'Streak Multiplier Snowball',
          body: 'Answering in under 4 seconds with 0 clues on a 5-answer streak multiplies your round points dramatically compared to slow guessed answers.',
          result: 'Top Blitz runs easily break 2,000+ points!',
        },
      },
      {
        id: 'rules',
        shortLabel: 'Rules',
        phaseLabel: 'UNDERSTAND THE RULES',
        title: 'Scoring, Clues & Party Race Rules',
        callout: 'Fair Seeded Decks',
        image: '/images/pokequiz-party-banner.jpg',
        description:
          'In Party Race, every player gets the exact same seeded silhouette deck so skill and speed decide the winner. Letting the timer hit 0 counts as a miss and breaks your streak.',
      },
      {
        id: 'winning',
        shortLabel: 'Win & Rewards',
        phaseLabel: 'WINNING AND REWARDS',
        title: 'Earn PokéCoins, XP & Leaderboard Fame',
        callout: 'Real Progression Rewards',
        image: '/images/card-pokequiz.jpg',
        description:
          'Finish Blitz or Endless runs to earn PokéCoins and Trainer XP automatically, and post your best score to the Global PokéQuiz Leaderboard.',
      },
      {
        id: 'ready',
        shortLabel: 'Ready',
        phaseLabel: 'READY TO PLAY',
        title: 'Ready to Shout “Who’s That Pokémon?!”',
        callout: 'Jump Into Round 1',
        image: '/images/card-pokequiz.jpg',
        description: 'Choose Blitz, Endless Streak, or Party Race and test your reflexes!',
        showSummary: true,
      },
    ],
  },
};
