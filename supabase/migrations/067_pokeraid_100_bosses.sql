-- ============================================================================
-- Migration 067: PokéRaid 100-Boss Registry & Daily UTC Board Expansion
-- ============================================================================
-- Expands `public.get_raid_boss_metadata(TEXT)` and `public.is_raid_boss_daily_featured(TEXT, DATE)`
-- to support all 100 Tier 2–6 Raid Bosses (20 per tier), mirroring `src/data/raidBosses.ts`
-- and `src/data/dailyRaidBoard.ts` 1:1.
-- Preserves `public.is_raid_room_member` RLS policies from migration 066 untouched.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_raid_boss_metadata(p_boss_id TEXT)
RETURNS TABLE (
  boss_id TEXT,
  dex_id INTEGER,
  species_id INTEGER,
  name TEXT,
  display_name TEXT,
  primary_type TEXT,
  secondary_type TEXT,
  base_tier SMALLINT,
  weight_kg DOUBLE PRECISION,
  height_m DOUBLE PRECISION,
  artwork_url TEXT,
  shiny_artwork_url TEXT
)
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT v.boss_id,
         v.dex_id,
         v.species_id,
         v.name,
         v.display_name,
         v.primary_type,
         v.secondary_type,
         v.base_tier::SMALLINT,
         v.weight_kg::DOUBLE PRECISION,
         v.height_m::DOUBLE PRECISION,
         'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' || v.dex_id || '.png',
         'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/' || v.dex_id || '.png'
  FROM (
    VALUES
      -- ==================== TIER 2 · APEX DUO (20 BOSSES) ====================
      ('solgaleo',          791,   791, 'solgaleo',          'Solgaleo',                 'psychic',  'steel',    2, 230.0,  3.4),
      ('lunala',            792,   792, 'lunala',            'Lunala',                   'psychic',  'ghost',    2, 120.0,  4.0),
      ('giratina-origin',   10007, 487, 'giratina-origin',   'Giratina (Origin)',        'ghost',    'dragon',   2, 650.0,  6.9),
      ('charizard',         6,     6,   'charizard',         'Charizard',                'fire',     'flying',   2,  90.5,  1.7),
      ('greninja',          658,   658, 'greninja',          'Greninja',                 'water',    'dark',     2,  40.0,  1.5),
      ('sceptile',          254,   254, 'sceptile',          'Sceptile',                 'grass',    NULL,       2,  52.2,  1.7),
      ('gengar',            94,    94,  'gengar',            'Gengar',                   'ghost',    'poison',   2,  40.5,  1.5),
      ('dragonite',         149,   149, 'dragonite',         'Dragonite',                'dragon',   'flying',   2, 210.0,  2.2),
      ('scizor',            212,   212, 'scizor',            'Scizor',                   'bug',      'steel',    2, 118.0,  1.8),
      ('suicune',           245,   245, 'suicune',           'Suicune',                  'water',    NULL,       2, 187.0,  2.0),
      ('uxie',              480,   480, 'uxie',              'Uxie',                     'psychic',  NULL,       2,   0.3,  0.3),
      ('mesprit',           481,   481, 'mesprit',           'Mesprit',                  'psychic',  NULL,       2,   0.3,  0.3),
      ('azelf',             482,   482, 'azelf',             'Azelf',                    'psychic',  NULL,       2,   0.3,  0.3),
      ('raikou',            243,   243, 'raikou',            'Raikou',                   'electric', NULL,       2, 178.0,  1.9),
      ('entei',             244,   244, 'entei',             'Entei',                    'fire',     NULL,       2, 198.0,  2.1),
      ('articuno',          144,   144, 'articuno',          'Articuno',                 'ice',      'flying',   2,  55.4,  1.7),
      ('zapdos',            145,   145, 'zapdos',            'Zapdos',                   'electric', 'flying',   2,  52.6,  1.6),
      ('moltres',           146,   146, 'moltres',           'Moltres',                  'fire',     'flying',   2,  60.0,  2.0),
      ('lucario',           448,   448, 'lucario',           'Lucario',                  'fighting', 'steel',    2,  54.0,  1.2),
      ('garchomp',          445,   445, 'garchomp',          'Garchomp',                 'dragon',   'ground',   2,  95.0,  1.9),

      -- ==================== TIER 3 · MYTHIC TRIO (20 BOSSES) ====================
      ('kyurem-black',      10022, 646, 'kyurem-black',      'Black Kyurem',             'dragon',   'ice',      3, 325.0,  3.3),
      ('kyurem-white',      10023, 646, 'kyurem-white',      'White Kyurem',             'dragon',   'ice',      3, 325.0,  3.6),
      ('zacian-crowned',    10188, 888, 'zacian-crowned',    'Crowned Sword Zacian',     'fairy',    'steel',    3, 355.0,  2.8),
      ('zamazenta-crowned', 10189, 889, 'zamazenta-crowned', 'Crowned Shield Zamazenta', 'fighting', 'steel',    3, 785.0,  2.9),
      ('zacian',            888,   888, 'zacian',            'Zacian',                   'fairy',    NULL,       3, 110.0,  2.8),
      ('thundurus',         642,   642, 'thundurus',         'Thundurus',                'electric', 'flying',   3,  61.0,  1.5),
      ('thundurus-therian', 10020, 642, 'thundurus-therian', 'Thundurus (Therian)',      'electric', 'flying',   3,  61.0,  3.0),
      ('tornadus-therian',  10019, 641, 'tornadus-therian',  'Tornadus (Therian)',       'flying',   NULL,       3,  63.0,  1.4),
      ('landorus-therian',  10021, 645, 'landorus-therian',  'Landorus (Therian)',       'ground',   'flying',   3,  68.0,  1.3),
      ('hoopa',             720,   720, 'hoopa',             'Hoopa',                    'psychic',  'ghost',    3,   9.0,  0.5),
      ('deoxys',            386,   386, 'deoxys',            'Deoxys',                   'psychic',  NULL,       3,  60.8,  1.7),
      ('darkrai',           491,   491, 'darkrai',           'Darkrai',                  'dark',     NULL,       3,  50.5,  1.5),
      ('latios',            381,   381, 'latios',            'Latios',                   'dragon',   'psychic',  3,  60.0,  2.0),
      ('latias',            380,   380, 'latias',            'Latias',                   'dragon',   'psychic',  3,  40.0,  1.4),
      ('heatran',           485,   485, 'heatran',           'Heatran',                  'fire',     'steel',    3, 430.0,  1.7),
      ('cresselia',         488,   488, 'cresselia',         'Cresselia',                'psychic',  NULL,       3,  85.6,  1.5),
      ('cobalion',          638,   638, 'cobalion',          'Cobalion',                 'steel',    'fighting', 3, 250.0,  2.1),
      ('terrakion',         639,   639, 'terrakion',         'Terrakion',                'rock',     'fighting', 3, 260.0,  1.9),
      ('virizion',          640,   640, 'virizion',          'Virizion',                 'grass',    'fighting', 3, 200.0,  2.0),
      ('nihilego',          793,   793, 'nihilego',          'Nihilego',                 'rock',     'poison',   3,  55.5,  1.2),

      -- ==================== TIER 4 · PRIMAL SURGE (20 BOSSES) ====================
      ('groudon-primal',    10078, 383, 'groudon-primal',    'Primal Groudon',           'ground',   'fire',     4, 999.7,  5.0),
      ('kyogre-primal',     10077, 382, 'kyogre-primal',     'Primal Kyogre',            'water',    NULL,       4, 430.0,  9.8),
      ('necrozma-dusk',     10155, 800, 'necrozma-dusk',     'Dusk Mane Necrozma',       'psychic',  'steel',    4, 460.0,  3.8),
      ('necrozma-dawn',     10156, 800, 'necrozma-dawn',     'Dawn Wings Necrozma',      'psychic',  'ghost',    4, 350.0,  4.2),
      ('mewtwo',            150,   150, 'mewtwo',            'Mewtwo',                   'psychic',  NULL,       4, 122.0,  2.0),
      ('lugia',             249,   249, 'lugia',             'Lugia',                    'psychic',  'flying',   4, 216.0,  5.2),
      ('ho-oh',             250,   250, 'ho-oh',             'Ho-Oh',                    'fire',     'flying',   4, 199.0,  3.8),
      ('rayquaza',          384,   384, 'rayquaza',          'Rayquaza',                 'dragon',   'flying',   4, 206.5,  7.0),
      ('dialga',            483,   483, 'dialga',            'Dialga',                   'steel',    'dragon',   4, 683.0,  5.4),
      ('palkia',            484,   484, 'palkia',            'Palkia',                   'water',    'dragon',   4, 336.0,  4.2),
      ('reshiram',          643,   643, 'reshiram',          'Reshiram',                 'dragon',   'fire',     4, 330.0,  3.2),
      ('zekrom',            644,   644, 'zekrom',            'Zekrom',                   'dragon',   'electric', 4, 345.0,  2.9),
      ('xerneas',           716,   716, 'xerneas',           'Xerneas',                  'fairy',    NULL,       4, 215.0,  3.0),
      ('yveltal',           717,   717, 'yveltal',           'Yveltal',                  'dark',     'flying',   4, 203.0,  5.8),
      ('buzzwole',          794,   794, 'buzzwole',          'Buzzwole',                 'bug',      'fighting', 4, 333.6,  2.4),
      ('pheromosa',         795,   795, 'pheromosa',         'Pheromosa',                'bug',      'fighting', 4,  25.0,  1.8),
      ('xurkitree',         796,   796, 'xurkitree',         'Xurkitree',                'electric', NULL,       4, 100.0,  3.8),
      ('kartana',           798,   798, 'kartana',           'Kartana',                  'grass',    'steel',    4,   0.1,  0.3),
      ('roaring-moon',      1005,  1005,'roaring-moon',      'Roaring Moon',             'dragon',   'dark',     4, 380.0,  2.0),
      ('iron-valiant',      1006,  1006,'iron-valiant',      'Iron Valiant',             'fairy',    'fighting', 4,  35.0,  1.4),

      -- ==================== TIER 5 · MEGA SOVEREIGN (20 BOSSES) ====================
      ('rayquaza-mega',     10079, 384, 'rayquaza-mega',     'Mega Rayquaza',            'dragon',   'flying',   5, 392.0, 10.8),
      ('mewtwo-mega-x',     10043, 150, 'mewtwo-mega-x',     'Mega Mewtwo X',            'psychic',  'fighting', 5, 127.0,  2.3),
      ('mewtwo-mega-y',     10044, 150, 'mewtwo-mega-y',     'Mega Mewtwo Y',            'psychic',  NULL,       5,  33.0,  1.5),
      ('charizard-mega-x',  10034, 6,   'charizard-mega-x',  'Mega Charizard X',         'fire',     'dragon',   5, 110.5,  1.7),
      ('charizard-mega-y',  10035, 6,   'charizard-mega-y',  'Mega Charizard Y',         'fire',     'flying',   5, 100.5,  1.7),
      ('sceptile-mega',     10065, 254, 'sceptile-mega',     'Mega Sceptile',            'grass',    'dragon',   5,  55.2,  1.9),
      ('gengar-mega',       10038, 94,  'gengar-mega',       'Mega Gengar',              'ghost',    'poison',   5,  40.5,  1.4),
      ('scizor-mega',       10046, 212, 'scizor-mega',       'Mega Scizor',              'bug',      'steel',    5, 125.0,  2.0),
      ('lucario-mega',      10059, 448, 'lucario-mega',      'Mega Lucario',             'fighting', 'steel',    5,  57.5,  1.3),
      ('garchomp-mega',     10058, 445, 'garchomp-mega',     'Mega Garchomp',            'dragon',   'ground',   5,  95.0,  1.9),
      ('metagross-mega',    10076, 376, 'metagross-mega',    'Mega Metagross',           'steel',    'psychic',  5, 942.9,  2.5),
      ('tyranitar-mega',    10049, 248, 'tyranitar-mega',    'Mega Tyranitar',           'rock',     'dark',     5, 255.0,  2.5),
      ('salamence-mega',    10089, 373, 'salamence-mega',    'Mega Salamence',           'dragon',   'flying',   5, 112.6,  1.8),
      ('blaziken-mega',     10050, 257, 'blaziken-mega',     'Mega Blaziken',            'fire',     'fighting', 5,  52.0,  1.9),
      ('swampert-mega',     10064, 260, 'swampert-mega',     'Mega Swampert',            'water',    'ground',   5, 102.0,  1.9),
      ('venusaur-mega',     10033, 3,   'venusaur-mega',     'Mega Venusaur',            'grass',    'poison',   5, 155.5,  2.4),
      ('blastoise-mega',    10036, 9,   'blastoise-mega',    'Mega Blastoise',           'water',    NULL,       5, 101.1,  1.6),
      ('gyarados-mega',     10041, 130, 'gyarados-mega',     'Mega Gyarados',            'water',    'dark',     5, 305.0,  6.5),
      ('gardevoir-mega',    10051, 282, 'gardevoir-mega',    'Mega Gardevoir',           'psychic',  'fairy',    5,  48.4,  1.6),
      ('diancie-mega',      10075, 719, 'diancie-mega',      'Mega Diancie',             'rock',     'fairy',    5,  27.8,  1.1),

      -- ==================== TIER 6 · CALAMITY RAID (20 BOSSES) ====================
      ('necrozma-ultra',    10157, 800, 'necrozma-ultra',    'Ultra Necrozma',           'psychic',  'dragon',   6, 230.0,  7.5),
      ('eternatus',         890,   890, 'eternatus',         'Eternatus',                'poison',   'dragon',   6, 950.0, 20.0),
      ('arceus',            493,   493, 'arceus',            'Arceus',                   'normal',   NULL,       6, 320.0,  3.2),
      ('hoopa-unbound',     10086, 720, 'hoopa-unbound',     'Hoopa Unbound',            'psychic',  'dark',     6, 490.0,  6.5),
      ('deoxys-attack',     10001, 386, 'deoxys-attack',     'Deoxys (Attack)',          'psychic',  NULL,       6,  60.8,  1.7),
      ('greninja-ash',      10116, 658, 'greninja-ash',      'Ash-Greninja',             'water',    'dark',     6,  40.0,  1.5),
      ('zygarde-complete',  10120, 718, 'zygarde-complete',  'Zygarde Complete',         'dragon',   'ground',   6, 610.0,  4.5),
      ('dialga-origin',     10245, 483, 'dialga-origin',     'Dialga (Origin)',          'steel',    'dragon',   6, 848.7,  7.0),
      ('palkia-origin',     10246, 484, 'palkia-origin',     'Palkia (Origin)',          'water',    'dragon',   6, 659.0,  6.3),
      ('calyrex-ice',       10193, 898, 'calyrex-ice',       'Calyrex (Ice Rider)',      'psychic',  'ice',      6, 809.1,  2.4),
      ('calyrex-shadow',    10194, 898, 'calyrex-shadow',    'Calyrex (Shadow Rider)',   'psychic',  'ghost',    6,  53.6,  2.4),
      ('koraidon',          1007,  1007,'koraidon',          'Koraidon',                 'fighting', 'dragon',   6, 303.0,  2.5),
      ('miraidon',          1008,  1008,'miraidon',          'Miraidon',                 'electric', 'dragon',   6, 240.0,  3.5),
      ('terapagos',         1024,  1024,'terapagos',         'Terapagos',                'normal',   NULL,       6,  77.0,  1.7),
      ('walking-wake',      1009,  1009,'walking-wake',      'Walking Wake',             'water',    'dragon',   6, 280.0,  3.5),
      ('iron-leaves',       1010,  1010,'iron-leaves',       'Iron Leaves',              'grass',    'psychic',  6, 125.0,  1.5),
      ('regigigas',         486,   486, 'regigigas',         'Regigigas',                'normal',   NULL,       6, 420.0,  3.7),
      ('marshadow',         802,   802, 'marshadow',         'Marshadow',                'fighting', 'ghost',    6,  22.2,  0.7),
      ('zeraora',           807,   807, 'zeraora',           'Zeraora',                  'electric', NULL,       6,  44.5,  1.5),
      ('guzzlord',          799,   799, 'guzzlord',          'Guzzlord',                 'dark',     'dragon',   6, 888.0,  5.5)
  ) AS v(boss_id, dex_id, species_id, name, display_name, primary_type, secondary_type, base_tier, weight_kg, height_m)
  WHERE v.boss_id = LOWER(TRIM(COALESCE(p_boss_id, 'solgaleo')));
$$;

CREATE OR REPLACE FUNCTION public.is_raid_boss_daily_featured(
  p_boss_id TEXT,
  p_utc_date DATE DEFAULT (NOW() AT TIME ZONE 'UTC')::DATE
)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_clean TEXT := LOWER(TRIM(COALESCE(p_boss_id, '')));
  v_day INTEGER := ABS(p_utc_date - DATE '1970-01-01');
  v_t2 TEXT[] := ARRAY[
    'solgaleo', 'lunala', 'giratina-origin', 'charizard', 'greninja',
    'sceptile', 'gengar', 'dragonite', 'scizor', 'suicune',
    'uxie', 'mesprit', 'azelf', 'raikou', 'entei',
    'articuno', 'zapdos', 'moltres', 'lucario', 'garchomp'
  ];
  v_t3 TEXT[] := ARRAY[
    'kyurem-black', 'kyurem-white', 'zacian-crowned', 'zamazenta-crowned', 'zacian',
    'thundurus', 'thundurus-therian', 'tornadus-therian', 'landorus-therian', 'hoopa',
    'deoxys', 'darkrai', 'latios', 'latias', 'heatran',
    'cresselia', 'cobalion', 'terrakion', 'virizion', 'nihilego'
  ];
  v_t4 TEXT[] := ARRAY[
    'groudon-primal', 'kyogre-primal', 'necrozma-dusk', 'necrozma-dawn', 'mewtwo',
    'lugia', 'ho-oh', 'rayquaza', 'dialga', 'palkia',
    'reshiram', 'zekrom', 'xerneas', 'yveltal', 'buzzwole',
    'pheromosa', 'xurkitree', 'kartana', 'roaring-moon', 'iron-valiant'
  ];
  v_t5 TEXT[] := ARRAY[
    'rayquaza-mega', 'mewtwo-mega-x', 'mewtwo-mega-y', 'charizard-mega-x', 'charizard-mega-y',
    'sceptile-mega', 'gengar-mega', 'scizor-mega', 'lucario-mega', 'garchomp-mega',
    'metagross-mega', 'tyranitar-mega', 'salamence-mega', 'blaziken-mega', 'swampert-mega',
    'venusaur-mega', 'blastoise-mega', 'gyarados-mega', 'gardevoir-mega', 'diancie-mega'
  ];
  v_t6 TEXT[] := ARRAY[
    'necrozma-ultra', 'eternatus', 'arceus', 'hoopa-unbound', 'deoxys-attack',
    'greninja-ash', 'zygarde-complete', 'dialga-origin', 'palkia-origin', 'calyrex-ice',
    'calyrex-shadow', 'koraidon', 'miraidon', 'terapagos', 'walking-wake',
    'iron-leaves', 'regigigas', 'marshadow', 'zeraora', 'guzzlord'
  ];
BEGIN
  RETURN v_clean IN (
    v_t2[((v_day + 0) % array_length(v_t2, 1)) + 1],
    v_t3[((v_day + 1) % array_length(v_t3, 1)) + 1],
    v_t4[((v_day + 2) % array_length(v_t4, 1)) + 1],
    v_t5[((v_day + 3) % array_length(v_t5, 1)) + 1],
    v_t6[((v_day + 4) % array_length(v_t6, 1)) + 1]
  );
END;
$$;
