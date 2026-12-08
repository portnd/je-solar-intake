import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PhoneLink, formatPhone } from './controls.tsx';

describe('phone', () => {
  it('formats Thai mobile and landline numbers for reading', () => {
    expect(formatPhone('0935982979')).toBe('093-598-2979');
    expect(formatPhone('054123456')).toBe('05-412-3456');
    expect(formatPhone('+66 93')).toBe('+66 93');
  });

  it('links to the digits', () => {
    render(<PhoneLink phone="093-598-2979" />);
    expect(screen.getByRole('link', { name: 'โทร 093-598-2979' })).toHaveAttribute(
      'href',
      'tel:0935982979',
    );
  });
});
