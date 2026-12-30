import Customization3DPreview from './Customization3DPreview.jsx';

export default function ClothingPreview3D({
  slotKind = 'outerwear', // 'shirt' | 'outerwear' | 'pants' | 'shoes' | 'preset'
  itemId,
  config,
  label,
  className = '',
}) {
  return (
    <Customization3DPreview
      slotKind={slotKind}
      itemId={itemId}
      config={config}
      label={label}
      className={className}
    />
  );
}
