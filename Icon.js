import { SPRITE } from '@/lib/sprite';

// One hidden sprite with every icon. Render it once, in the layout.
export function IconSprite() {
  return (
    <svg
      width="0"
      height="0"
      style={{ position: 'absolute' }}
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: SPRITE }}
    />
  );
}

export default function Icon({ id, className = '', style }) {
  return (
    <svg className={className ? `ic ${className}` : 'ic'} style={style} aria-hidden="true">
      <use href={`#i-${id}`} />
    </svg>
  );
}
