import Customization3DPreview from './Customization3DPreview.jsx';

export default function AccessoryPreview3D({
  slotKey, // 'headwear' | 'eyewear' | 'neck' | 'back' | 'wrist'
  itemId,
  config,
  label,
  className = '',
}) {
  return (
    <Customization3DPreview
      slotKind={`accessories.${slotKey}`}
      itemId={itemId}
      config={config}
      label={label}
      className={className}
    />
  );
}
