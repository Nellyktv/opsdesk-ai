import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import t from '../i18n/ru.json';
interface Props {
  title: string;
  children: ReactNode;
  onClose: () => void;
}
export const Panel = ({ title, children, onClose }: Props) => {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="panel">
        <div className="row panelHeading">
          <h2>{title}</h2>
          <button className="icon" aria-label={t.closePanel} onClick={onClose}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
};
