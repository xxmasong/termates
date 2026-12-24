import { useCallback, useEffect, useRef } from 'react';

import { Icon, type IconName } from '@/components/atoms';
import { classNames } from '@/lib/utils';

export interface ActionMenuItem {
  id: string;
  label: string;
  icon?: IconName;
  disabled?: boolean;
  onSelect: () => void;
}

export interface ActionMenuProps {
  label: string;
  items: ActionMenuItem[];
  icon?: IconName;
  className?: string;
}

/**
 * A compact dropdown for places where a row of buttons does not fit. Built on
 * <details>, so it opens without script; tapping outside or Escape closes it.
 */
export const ActionMenu: React.FC<ActionMenuProps> = ({
  label,
  items,
  icon = 'dots',
  className,
}) => {
  const ref = useRef<HTMLDetailsElement>(null);

  const close = useCallback(() => {
    if (ref.current) ref.current.open = false;
  }, []);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      if (ref.current?.open && !ref.current.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && ref.current?.open) {
        close();
        ref.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [close]);

  return (
    <details className={classNames('action-menu', className)} ref={ref}>
      <summary className="btn btn--ghost btn--sm action-menu__trigger">
        <Icon name={icon} size={12} />
        <span>{label}</span>
        <Icon name="chevD" size={11} />
      </summary>
      <div className="action-menu__list" role="menu">
        {items.map((item) => (
          <button
            className="action-menu__item"
            disabled={item.disabled}
            key={item.id}
            onClick={() => {
              close();
              item.onSelect();
            }}
            role="menuitem"
            type="button"
          >
            {item.icon ? <Icon name={item.icon} size={13} /> : null}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </details>
  );
};
