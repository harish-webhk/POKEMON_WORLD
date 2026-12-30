import Customization3DPreview from './Customization3DPreview.jsx';

export default function HairPreview3D({ itemId, config, label, className = '' }) {
  return (
    <Customization3DPreview
      slotKind="hair"
      itemId={itemId}
      config={config}
      label={label}
      className={className}
    />
  );
}
