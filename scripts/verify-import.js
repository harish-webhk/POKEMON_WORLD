import { getSupabaseAdmin, loadImportState } from './lib/supabaseAdmin.js';
import { calculateTypeEffectiveness } from '../src/utils/typeEffectiveness.js';

async function getExactCount(supabase, table, filterFn = null) {
  let query = supabase.from(table).select('*', { count: 'exact', head: true });
  if (filterFn) query = filterFn(query);
  const { count, error } = await query;
  if (error) throw new Error(`Count failed for ${table}: ${error.message}`);
  return count ?? 0;
}

async function verifyImport() {
  const supabase = getSupabaseAdmin();
  const state = await loadImportState();

  const [
    speciesCount,
    pokemonCount,
    formsCount,
    cosmeticFormsCount,
    megaCount,
    gmaxCount,
    regionalCount,
    abilitiesCount,
    movesCount,
    typeMatrixCount,
    missingArtCount,
    fallbackArtCount,
  ] = await Promise.all([
    getExactCount(supabase, 'pokemon_species'),
    getExactCount(supabase, 'pokemon'),
    getExactCount(supabase, 'pokemon_forms'),
    getExactCount(supabase, 'pokemon_forms', (q) => q.eq('form_classification', 'cosmetic')),
    getExactCount(supabase, 'pokemon', (q) => q.eq('form_classification', 'mega')),
    getExactCount(supabase, 'pokemon', (q) => q.eq('form_classification', 'gmax')),
    getExactCount(supabase, 'pokemon', (q) => q.eq('form_classification', 'regional')),
    getExactCount(supabase, 'abilities'),
    getExactCount(supabase, 'moves'),
    getExactCount(supabase, 'type_effectiveness'),
    getExactCount(supabase, 'pokemon', (q) => q.eq('has_official_artwork', false)),
    getExactCount(supabase, 'pokemon', (q) => q.eq('is_artwork_fallback', true)),
  ]);

  // Verify Charizard type effectiveness using DB rows
  const { data: typeRows, error: typeErr } = await supabase
    .from('type_effectiveness')
    .select('attacking_type, defending_type, multiplier');
  if (typeErr) throw new Error(`Failed loading type_effectiveness: ${typeErr.message}`);

  const charizardMatchup = calculateTypeEffectiveness(['fire', 'flying'], typeRows);

  // Verify sample Pokémon (Charizard #6 and Charizard Mega X #10034)
  const { data: sampleCharizard } = await supabase
    .from('pokemon')
    .select('id, display_name, official_artwork_url, pokemon_stats(*)')
    .in('id', [6, 10034]);

  console.log('\n====================================================');
  console.log('  SUPABASE DATABASE VERIFICATION SUMMARY');
  console.log('====================================================');
  console.log(`  Total species imported:       ${speciesCount}`);
  console.log(`  Total varieties imported:     ${pokemonCount}`);
  console.log(`    - Mega varieties:           ${megaCount}`);
  console.log(`    - Gigantamax varieties:     ${gmaxCount}`);
  console.log(`    - Regional varieties:       ${regionalCount}`);
  console.log(`  Total forms imported:         ${formsCount}`);
  console.log(`    - Cosmetic forms:           ${cosmeticFormsCount}`);
  console.log(`  Total abilities imported:     ${abilitiesCount}`);
  console.log(`  Total moves imported:         ${movesCount}`);
  console.log(`  Type effectiveness rows:      ${typeMatrixCount}`);
  console.log(`  Fallback artwork varieties:   ${fallbackArtCount}`);
  console.log(`  Missing artwork varieties:    ${missingArtCount}`);
  console.log('  Failed records logged:');
  for (const [stage, list] of Object.entries(state.failed || {})) {
    console.log(`    - ${stage}: ${(list || []).length}`);
  }
  console.log('\n  Type Effectiveness Check (Charizard: fire / flying):');
  console.log(`    - 4x weaknesses: ${charizardMatchup.doubleWeaknesses.join(', ')}`);
  console.log(`    - 2x weaknesses: ${charizardMatchup.weaknesses.join(', ')}`);
  console.log(`    - 0x immunities: ${charizardMatchup.immunities.join(', ')}`);
  console.log('\n  Sample Variety Records:');
  for (const row of sampleCharizard || []) {
    console.log(
      `    - #${row.id} ${row.display_name} | BST: ${row.pokemon_stats?.base_stat_total} | Art: ${row.official_artwork_url}`
    );
  }
  console.log('====================================================\n');
}

verifyImport().catch((err) => {
  console.error('[Verify] Error:', err.message);
  process.exit(1);
});
