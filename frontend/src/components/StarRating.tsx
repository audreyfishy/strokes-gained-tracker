import React, { useState } from 'react';
import './StarRating.css';

interface StarRatingProps {
  value: number | null;
  onChange: (value: number) => void;
  max?: number;
  labels?: string[];
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
}

const StarRating: React.FC<StarRatingProps> = ({
  value,
  onChange,
  max = 5,
  labels,
  size = 'md',
  disabled = false,
}) => {
  const [hoverValue, setHoverValue] = useState<number | null>(null);

  const handleMouseEnter = (index: number) => {
    if (!disabled) {
      setHoverValue(index);
    }
  };

  const handleMouseLeave = () => {
    if (!disabled) {
      setHoverValue(null);
    }
  };

  const handleClick = (index: number) => {
    if (!disabled) {
      onChange(index);
    }
  };

  const currentDisplayValue = hoverValue !== null ? hoverValue : (value || 0);
  const currentLabel = labels && currentDisplayValue > 0 ? labels[currentDisplayValue - 1] : '';

  return (
    <div className={`star-rating-container star-rating--${size} ${disabled ? 'star-rating--disabled' : ''}`}>
      <div className="star-rating-stars">
        {[...Array(max)].map((_, i) => {
          const index = i + 1;
          const isFilled = index <= currentDisplayValue;

          return (
            <button
              key={index}
              type="button"
              className={`star-btn ${isFilled ? 'star-btn--filled' : ''}`}
              onMouseEnter={() => handleMouseEnter(index)}
              onMouseLeave={handleMouseLeave}
              onClick={() => handleClick(index)}
              disabled={disabled}
              aria-label={`${index} stars`}
            >
              <i className={`bi ${isFilled ? 'bi-star-fill' : 'bi-star'}`}></i>
            </button>
          );
        })}
      </div>
      {currentLabel && (
        <div className="star-rating-label">
          {currentLabel}
        </div>
      )}
    </div>
  );
};

export default StarRating;
