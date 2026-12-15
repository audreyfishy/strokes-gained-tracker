import React, { createContext, useContext, useState, ReactNode } from 'react';
import Modal from './Modal';

interface ModalConfig {
  title?: string;
  message: string;
  onConfirm?: () => void;
  onCancel?: () => void;
  confirmText?: string;
  cancelText?: string;
  type?: 'info' | 'warning' | 'error';
}

interface ModalInstance extends ModalConfig {
  id: string;
}

interface ModalContextType {
  showModal: (config: ModalConfig) => void;
  hideModal: (id: string) => void;
  hideAllModals: () => void;
}

const ModalContext = createContext<ModalContextType | undefined>(undefined);

export const useModal = () => {
  const context = useContext(ModalContext);
  if (!context) {
    throw new Error('useModal must be used within a ModalProvider');
  }
  return context;
};

interface ModalProviderProps {
  children: ReactNode;
}

export const ModalProvider: React.FC<ModalProviderProps> = ({ children }) => {
  const [modals, setModals] = useState<ModalInstance[]>([]);

  const showModal = (config: ModalConfig) => {
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
    const modal: ModalInstance = {
      id,
      ...config,
    };
    setModals(prev => [...prev, modal]);
  };

  const hideModal = (id: string) => {
    setModals(prev => prev.filter(modal => modal.id !== id));
  };

  const hideAllModals = () => {
    setModals([]);
  };

  return (
    <ModalContext.Provider value={{ showModal, hideModal, hideAllModals }}>
      {children}
      {modals.map((modal, index) => (
        <Modal
          key={modal.id}
          title={modal.title}
          message={modal.message}
          onConfirm={() => {
            modal.onConfirm?.();
            hideModal(modal.id);
          }}
          onCancel={() => {
            modal.onCancel?.();
            hideModal(modal.id);
          }}
          confirmText={modal.confirmText}
          cancelText={modal.cancelText}
          type={modal.type}
          zIndex={1100 + index}
        />
      ))}
    </ModalContext.Provider>
  );
};