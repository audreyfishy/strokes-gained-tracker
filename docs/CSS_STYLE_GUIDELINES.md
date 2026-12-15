# CSS Style Guidelines for SG Tracker

## Overview
This document contains CSS styles that may be needed for future implementations in the SG Tracker application. These styles ensure consistent appearance and layout across different components.

## Layout Styles

### Full-width Layout Override
```css
/* mainタグのデフォルトスタイルを上書き */
main:has(.tracker-optimized) {
  background: transparent;
  border: none;
  border-radius: 0;
  padding: 0;
  /* Negative margin to counteract .layout-shell padding */
  margin: calc(-1 * clamp(1.6rem, 4vw, 2.25rem)) calc(-1 * clamp(1rem, 5vw, 1.4rem)) calc(-1 * clamp(2.2rem, 6vw, 3rem));
}

.tracker-optimized {
  min-height: 100vh;
  background: #f8fafc;
  padding-bottom: 1rem;
}

/* ========== Header ========== */
.tracker-header {
  background: linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%);
  color: white;
  padding: 0.6rem 1rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.header-title h1 {
  font-size: 1rem;
  font-weight: 700;
  margin: 0;
  line-height: 1.3;
}

.header-title p {
  font-size: 0.7rem;
  margin: 0.15rem 0 0;
  opacity: 0.9;
}

.status-badge {
  display: inline-block;
  padding: 0.25rem 0.7rem;
  border-radius: 14px;
  font-size: 0.65rem;
  font-weight: 700;
  margin-top: 0.4rem;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.status-badge.draft {
  background: white;
  color: #64748b;
  border: 1.5px solid rgba(100, 116, 139, 0.25);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}

.status-badge.completed {
  background: linear-gradient(135deg, rgba(34, 197, 94, 0.15), rgba(16, 185, 129, 0.15));
  color: #059669;
  border: 1px solid rgba(34, 197, 94, 0.3);
  box-shadow: 0 1px 3px rgba(34, 197, 94, 0.15);
}

.header-actions {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.btn-complete {
  background: #22c55e;
  border: none;
  color: white;
  padding: 0.5rem 1rem;
  border-radius: 8px;
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: 0 2px 8px rgba(34, 197, 94, 0.3);
}
```

## Purpose
These styles are designed to:
- Override container padding for full-width layouts
- Provide consistent header styling with gradients and status indicators
- Ensure proper spacing and visual hierarchy
- Maintain responsive behavior across different screen sizes

## Usage Notes
- Use `tracker-optimized` class on main containers that need full-width layout
- Combine with existing button and form styles for consistency
- The negative margins counteract default layout padding to achieve edge-to-edge design