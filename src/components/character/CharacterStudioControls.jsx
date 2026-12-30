import { Check, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  ACCESSORY_SLOTS,
  EYE_COLORS,
  EYE_STYLES,
  FACIAL_DETAILS,
  FACIAL_EXPRESSIONS,
  GARMENT_COLORS,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_PRESETS,
  OUTERWEAR_STYLES,
  PANTS_STYLES,
  SHIRT_STYLES,
  SHOE_STYLES,
  SKIN_TONES,
} from '../../character/characterCatalog.js';
import { applyOutfitPreset } from '../../character/characterValidation.js';
import AccessoryPreview3D from './previews/AccessoryPreview3D.jsx';
import ClothingPreview3D from './previews/ClothingPreview3D.jsx';
import FacePreview3D from './previews/FacePreview3D.jsx';
import HairPreview3D from './previews/HairPreview3D.jsx';

function SwatchBar({ label, items, selectedId, onSelect }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-slate-300">
        <span>{label}</span>
        <span className="text-[#20E6F0]">
          {items.find((i) => i.id === selectedId)?.label || ''}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {items.map((swatch) => {
          const active = swatch.id === selectedId;
          return (
            <button
              key={swatch.id}
              type="button"
              onClick={() => onSelect(swatch.id)}
              title={swatch.label}
              aria-label={`${label}: ${swatch.label}`}
              aria-pressed={active}
              className={`relative w-8 h-8 rounded-full border-2 transition-all cursor-pointer flex items-center justify-center ${
                active
                  ? 'border-[#20E6F0] scale-110 shadow-[0_0_14px_rgba(32,230,240,0.45)] ring-2 ring-[#20E6F0]/35'
                  : 'border-slate-700 hover:border-slate-400'
              }`}
              style={{ backgroundColor: swatch.hex }}
            >
              {active && (
                <Check
                  className={`w-3.5 h-3.5 stroke-[3] ${
                    swatch.id === 'white' || swatch.id === 'blonde' || swatch.id === 'fair'
                      ? 'text-slate-950'
                      : 'text-white'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function render3DOptionPreview({ slotKind, itemId, label, previewConfig }) {
  if (slotKind === 'hair') {
    return <HairPreview3D itemId={itemId} config={previewConfig} label={label} />;
  }
  if (slotKind === 'eyes' || slotKind === 'face') {
    return <FacePreview3D slotKind={slotKind} itemId={itemId} config={previewConfig} label={label} />;
  }
  if (slotKind?.startsWith('accessories.')) {
    const slotKey = slotKind.split('.')[1];
    return <AccessoryPreview3D slotKey={slotKey} itemId={itemId} config={previewConfig} label={label} />;
  }
  return (
    <ClothingPreview3D
      slotKind={slotKind || 'outerwear'}
      itemId={itemId}
      config={previewConfig}
      label={label}
    />
  );
}

function OptionGrid({
  items,
  selectedId,
  onSelect,
  previewFactory = null,
  slotKind = null,
  columns = 'grid-cols-2 sm:grid-cols-3',
}) {
  return (
    <div className={`grid ${columns} gap-2.5`}>
      {items.map((item) => {
        const active = item.id === selectedId;
        const previewConfig = previewFactory ? previewFactory(item.id) : null;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            aria-pressed={active}
            className={`relative rounded-xl border p-2.5 text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
              active
                ? 'bg-[#102038] border-[#20E6F0] shadow-[0_0_18px_rgba(32,230,240,0.18)] ring-1 ring-[#20E6F0]/40'
                : 'bg-[#080E18]/90 border-slate-800 hover:border-slate-600 hover:bg-[#0D1626]'
            }`}
          >
            {active && (
              <span className="absolute top-1.5 right-1.5 z-10 w-4 h-4 rounded-full bg-[#20E6F0] text-slate-950 flex items-center justify-center">
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </span>
            )}
            {previewConfig && (
              <div className="w-full h-[84px] rounded-lg bg-[#060B16] border border-slate-800/80 overflow-hidden flex items-center justify-center">
                {render3DOptionPreview({ slotKind, itemId: item.id, label: item.label, previewConfig })}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-white truncate">{item.label}</div>
              {(item.tag || item.category) && (
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {item.tag || item.category}
                </div>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}

export default function CharacterStudioControls({
  category,
  config,
  customPresets = [],
  activePresetId = null,
  onPatchConfig,
  onPatchAccessory,
  onApplyPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
}) {
  const [presetNameInput, setPresetNameInput] = useState('');

  if (category === 'hair') {
    return (
      <div className="space-y-5">
        <OptionGrid
          items={HAIR_STYLES}
          selectedId={config.hairStyle}
          slotKind="hair"
          onSelect={(id) => onPatchConfig({ hairStyle: id })}
          previewFactory={(hairStyle) => ({ ...config, hairStyle, _variant: 'portrait' })}
        />
        <div className="pt-3 border-t border-slate-800">
          <SwatchBar
            label="Hair Colour"
            items={HAIR_COLORS}
            selectedId={config.hairColor}
            onSelect={(id) => onPatchConfig({ hairColor: id })}
          />
        </div>
      </div>
    );
  }

  if (category === 'eyes') {
    return (
      <div className="space-y-5">
        <OptionGrid
          items={EYE_STYLES}
          selectedId={config.eyeStyle}
          slotKind="eyes"
          onSelect={(id) => onPatchConfig({ eyeStyle: id })}
          previewFactory={(eyeStyle) => ({ ...config, eyeStyle, _variant: 'portrait' })}
        />
        <div className="pt-3 border-t border-slate-800">
          <SwatchBar
            label="Eye Colour"
            items={EYE_COLORS}
            selectedId={config.eyeColor}
            onSelect={(id) => onPatchConfig({ eyeColor: id })}
          />
        </div>
      </div>
    );
  }

  if (category === 'face') {
    return (
      <div className="space-y-5">
        <SwatchBar
          label="Skin Tone"
          items={SKIN_TONES}
          selectedId={config.skinTone}
          onSelect={(id) => onPatchConfig({ skinTone: id })}
        />
        <div className="pt-3 border-t border-slate-800 space-y-2">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-300">
            Facial Expression
          </div>
          <OptionGrid
            items={FACIAL_EXPRESSIONS}
            selectedId={config.expression}
            slotKind="face"
            onSelect={(id) => onPatchConfig({ expression: id })}
            previewFactory={(expression) => ({ ...config, expression, _variant: 'portrait' })}
          />
        </div>
        <div className="pt-3 border-t border-slate-800 space-y-2">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-300">
            Facial Details
          </div>
          <OptionGrid
            items={FACIAL_DETAILS}
            selectedId={config.facialDetail}
            slotKind="face"
            onSelect={(id) => onPatchConfig({ facialDetail: id })}
            previewFactory={(facialDetail) => ({ ...config, facialDetail, _variant: 'portrait' })}
            columns="grid-cols-2"
          />
        </div>
      </div>
    );
  }

  if (category === 'shirt') {
    return (
      <div className="space-y-5">
        <OptionGrid
          items={SHIRT_STYLES}
          selectedId={config.shirt}
          slotKind="shirt"
          colorId={config.shirtColor}
          onSelect={(id) => onPatchConfig({ shirt: id })}
          previewFactory={(shirt) => ({ ...config, shirt, outerwear: 'none', _variant: 'full' })}
        />
        <div className="pt-3 border-t border-slate-800">
          <SwatchBar
            label="Shirt Colour"
            items={GARMENT_COLORS}
            selectedId={config.shirtColor}
            onSelect={(id) => onPatchConfig({ shirtColor: id })}
          />
        </div>
      </div>
    );
  }

  if (category === 'outerwear') {
    return (
      <div className="space-y-5">
        <OptionGrid
          items={OUTERWEAR_STYLES}
          selectedId={config.outerwear}
          slotKind="outerwear"
          colorId={config.outerwearColor}
          onSelect={(id) => onPatchConfig({ outerwear: id })}
          previewFactory={(outerwear) => ({ ...config, outerwear, _variant: 'full' })}
        />
        <div className="pt-3 border-t border-slate-800">
          <SwatchBar
            label="Jacket / Outerwear Colour"
            items={GARMENT_COLORS}
            selectedId={config.outerwearColor}
            onSelect={(id) => onPatchConfig({ outerwearColor: id })}
          />
        </div>
      </div>
    );
  }

  if (category === 'pants') {
    return (
      <div className="space-y-5">
        <OptionGrid
          items={PANTS_STYLES}
          selectedId={config.pants}
          slotKind="pants"
          colorId={config.pantsColor}
          onSelect={(id) => onPatchConfig({ pants: id })}
          previewFactory={(pants) => ({ ...config, pants, _variant: 'full' })}
        />
        <div className="pt-3 border-t border-slate-800">
          <SwatchBar
            label="Pants Colour"
            items={GARMENT_COLORS}
            selectedId={config.pantsColor}
            onSelect={(id) => onPatchConfig({ pantsColor: id })}
          />
        </div>
      </div>
    );
  }

  if (category === 'shoes') {
    return (
      <div className="space-y-5">
        <OptionGrid
          items={SHOE_STYLES}
          selectedId={config.shoes}
          slotKind="shoes"
          colorId={config.shoesColor}
          onSelect={(id) => onPatchConfig({ shoes: id })}
          previewFactory={(shoes) => ({ ...config, shoes, _variant: 'full' })}
        />
        <div className="pt-3 border-t border-slate-800">
          <SwatchBar
            label="Footwear Colour"
            items={GARMENT_COLORS}
            selectedId={config.shoesColor}
            onSelect={(id) => onPatchConfig({ shoesColor: id })}
          />
        </div>
      </div>
    );
  }

  if (category === 'accessories') {
    const acc = config.accessories || {};
    const slotDefs = [
      { key: 'headwear', title: 'Caps & Hats', items: ACCESSORY_SLOTS.headwear },
      { key: 'eyewear', title: 'Glasses & Goggles', items: ACCESSORY_SLOTS.eyewear },
      { key: 'neck', title: 'Headphones & Neckwear', items: ACCESSORY_SLOTS.neck },
      { key: 'back', title: 'Backpacks & Bags', items: ACCESSORY_SLOTS.back },
      { key: 'wrist', title: 'Wristbands & Bracers', items: ACCESSORY_SLOTS.wrist },
    ];
    return (
      <div className="space-y-4">
        {slotDefs.map((slot) => (
          <div key={slot.key} className="space-y-2 pb-3 border-b border-slate-800/80 last:border-b-0">
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-300">
              {slot.title}
            </div>
            <OptionGrid
              items={slot.items}
              selectedId={acc[slot.key] || 'none'}
              slotKind={`accessories.${slot.key}`}
              colorId={config.outerwearColor}
              onSelect={(id) => onPatchAccessory(slot.key, id)}
              previewFactory={(val) => ({
                ...config,
                accessories: { ...(config.accessories || {}), [slot.key]: val },
                _variant: 'portrait',
              })}
              columns="grid-cols-2"
            />
          </div>
        ))}
      </div>
    );
  }

  // Presets tab (5 curated presets + player's custom saved outfits)
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" />
          Curated Legends Outfits
        </div>
        <div className="space-y-2">
          {OUTFIT_PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            const previewConfig = applyOutfitPreset(config, preset);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset)}
                className={`w-full rounded-xl border p-2.5 text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                  active
                    ? 'bg-[#102038] border-[#20E6F0] ring-1 ring-[#20E6F0]/40'
                    : 'bg-[#080E18] border-slate-800 hover:border-amber-400/50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-16 h-16 rounded-lg bg-[#060B16] border border-slate-800 overflow-hidden shrink-0">
                    <ClothingPreview3D
                      slotKind="preset"
                      itemId={preset.id}
                      config={previewConfig}
                      label={preset.name}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/30"
                        style={{ backgroundColor: preset.badgeColor }}
                      />
                      <span className="text-xs font-black text-white truncate">{preset.name}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{preset.tagline}</div>
                  </div>
                </div>
                <span className="text-[10px] font-black uppercase text-[#20E6F0] shrink-0">
                  {active ? 'Active' : 'Equip'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Save Current Outfit as Custom Preset */}
      <div className="pt-3 border-t border-slate-800 space-y-2.5">
        <div className="text-[11px] font-black uppercase tracking-wider text-slate-300">
          Your Saved Outfit Presets ({customPresets.length}/8)
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            maxLength={32}
            value={presetNameInput}
            onChange={(e) => setPresetNameInput(e.target.value)}
            placeholder="Name this outfit look..."
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-[#20E6F0]"
          />
          <button
            type="button"
            disabled={customPresets.length >= 8}
            onClick={() => {
              onSaveCustomPreset(presetNameInput.trim() || `Custom Look #${customPresets.length + 1}`);
              setPresetNameInput('');
            }}
            className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-black text-xs uppercase inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Save
          </button>
        </div>

        {customPresets.length > 0 && (
          <div className="space-y-2 pt-1">
            {customPresets.map((cp) => (
              <div
                key={cp.id}
                className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
                  activePresetId === cp.id
                    ? 'bg-[#102038] border-[#20E6F0]'
                    : 'bg-[#080E18] border-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onApplyPreset(cp)}
                  className="flex-1 min-w-0 text-left flex items-center gap-2.5 cursor-pointer"
                >
                  <div className="w-12 h-12 rounded-lg bg-[#060B16] border border-slate-800 overflow-hidden shrink-0">
                    <ClothingPreview3D
                      slotKind="preset"
                      itemId={cp.id}
                      config={cp.config}
                      label={cp.name}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-white truncate">{cp.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {cp.config?.gender === 'female' ? 'Female Base' : 'Male Base'}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCustomPreset(cp.id)}
                  aria-label={`Delete preset ${cp.name}`}
                  className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/30 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
