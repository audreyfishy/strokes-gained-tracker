import React, { useEffect } from 'react';
import ReactDOM from 'react-dom';

interface ModalProps {
  title?: string;
  message: string;
  onConfirm?: () => void;
  onCancel?: () => void;
  confirmText?: string;
  cancelText?: string;
  type?: 'info' | 'warning' | 'error';
  zIndex?: number;
}

const Modal: React.FC<ModalProps> = ({
  title,
  message,
  onConfirm,
  onCancel,
  confirmText = 'OK',
  cancelText = 'キャンセル',
  type = 'info',
  zIndex = 1000,
}) => {
  useEffect(() => {
    if (true) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    return () => {
      document.body.style.overflow = 'unset';
    };
  }, []);

  const handleConfirm = () => {
    if (onConfirm) onConfirm();
  };

  const handleCancel = () => {
    if (onCancel) onCancel();
  };

  const getTypeClass = () => {
    switch (type) {
      case 'warning':
        return 'modal-warning';
      case 'error':
        return 'modal-error';
      default:
        return 'modal-info';
    }
  };

  const modalContent = (
    <div className="modal-overlay" style={{ zIndex }}>
      <div className={`modal-content ${getTypeClass()}`}>
        {title && <div className="modal-title">{title}</div>}
        <div className="modal-message">{message}</div>
        <div className="modal-buttons">
          {onCancel && (
            <button className="modal-button modal-button-cancel" onClick={handleCancel}>
              {cancelText}
            </button>
          )}
          <button className="modal-button modal-button-ok" onClick={handleConfirm}>
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );

  return ReactDOM.createPortal(modalContent, document.body);
};

export default Modal;