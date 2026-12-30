export default function MascotImage({ src, fallbackSrc, className = '', loading = 'lazy', alt = '' }) {
  return (
    <img
      src={src}
      alt={alt}
      aria-hidden={alt ? undefined : true}
      loading={loading}
      decoding="async"
      className={className}
      onError={(event) => {
        const image = event.currentTarget;
        if (fallbackSrc && image.src !== fallbackSrc) image.src = fallbackSrc;
        else image.style.display = 'none';
      }}
    />
  );
}
