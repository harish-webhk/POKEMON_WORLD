import Customization3DPreview from './Customization3DPreview.jsx';

export default function FacePreview3D({
  slotKind = 'face', // 'eyes' | 'face'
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
