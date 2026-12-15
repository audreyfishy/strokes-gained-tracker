import React from 'react';

interface LoadingSpinnerProps {
  size?: 'small' | 'medium' | 'large';
  message?: string;
}

const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({
  size = 'medium',
  message = '読み込み中...',
}) => {
  const sizeMap = {
    small: '24px',
    medium: '40px',
    large: '60px',
  };

  const spinnerSize = sizeMap[size];

  return (
    <div className="loading-spinner-container">
      <div
        className="loading-spinner"
        style={{
          width: spinnerSize,
          height: spinnerSize,
        }}
      >
        <div className="spinner-circle"></div>
      </div>
      {message && <p className="loading-message">{message}</p>}
      <style>{spinnerStyles}</style>
    </div>
  );
};

const spinnerStyles = `
.loading-spinner-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2rem;
  gap: 1rem;
}

.loading-spinner {
  position: relative;
  animation: rotate 1s linear infinite;
}

.spinner-circle {
  width: 100%;
  height: 100%;
  border: 3px solid rgba(61, 184, 255, 0.2);
  border-top-color: rgba(61, 184, 255, 1);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.loading-message {
  margin: 0;
  font-size: 0.875rem;
  color: #666;
  font-weight: 500;
}

/* Fullscreen loading overlay */
.loading-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(255, 255, 255, 0.9);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
}
`;

export default LoadingSpinner;
