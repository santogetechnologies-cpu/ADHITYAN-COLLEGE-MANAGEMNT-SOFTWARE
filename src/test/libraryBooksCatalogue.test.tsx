import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BooksCatalogueGallery, type CatalogueBook } from '@/components/library/BooksCatalogueGallery';

const SAMPLE_BOOKS: CatalogueBook[] = [
  {
    id: 'b-1',
    book_code: 'BK101',
    title: 'Clinical Pathology Essentials',
    author: 'Dr. Ananya Rao',
    isbn: '978-0-12-345678-9',
    category: 'Textbook',
    subject: 'Medical Lab Technology',
    class_level: 'Semester 1',
    type: 'Physical',
    status: 'Available',
    total_copies: 10,
    available_copies: 6,
    published_year: 2025,
    publisher: 'MedTech Press',
    cover_url: 'https://example.com/covers/pathology.jpg',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'b-2',
    book_code: 'BK102',
    title: 'Renal Dialysis Handbook',
    author: 'Prof. Karthik Menon',
    isbn: '978-0-98-765432-1',
    category: 'Reference',
    subject: 'Dialysis Technology',
    class_level: 'Semester 3',
    type: 'Physical',
    status: 'Issued',
    total_copies: 4,
    available_copies: 0,
    published_year: 2024,
    publisher: 'HealthCare Publishers',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'b-3',
    book_code: 'BK103',
    title: 'Cardiac Care Protocols',
    author: 'Dr. Meera Iyer',
    isbn: '978-1-11-222333-4',
    category: 'Journal',
    subject: 'Cardiac Care',
    class_level: 'All Classes',
    type: 'Physical',
    status: 'Available',
    total_copies: 0,
    available_copies: 0,
    published_year: 2023,
    publisher: 'Cardio India',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

describe('Library Books Catalogue Gallery', () => {
  it('renders book cards with cover image, availability badges, category filters, search, and read-only detail panel', async () => {
    render(<BooksCatalogueGallery books={SAMPLE_BOOKS} />);

    // Cards & cover image
    expect(screen.getByText('Clinical Pathology Essentials')).toBeInTheDocument();
    expect(screen.getAllByText('Renal Dialysis Handbook').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Cardiac Care Protocols').length).toBeGreaterThan(0);
    const coverImg = screen.getByAltText('Clinical Pathology Essentials') as HTMLImageElement;
    expect(coverImg.src).toContain('https://example.com/covers/pathology.jpg');

    // Availability status indicators
    expect(screen.getAllByText('Available').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Issued').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Out of Stock').length).toBeGreaterThan(0);

    // Filter by category
    fireEvent.click(screen.getByRole('button', { name: /Reference \(1\)/i }));
    expect(screen.getAllByText('Renal Dialysis Handbook').length).toBeGreaterThan(0);
    expect(screen.queryByText('Clinical Pathology Essentials')).toBeNull();

    // Reset category and search
    fireEvent.click(screen.getByRole('button', { name: /All \(3\)/i }));
    fireEvent.change(
      screen.getByPlaceholderText(/Search books by title, author, ISBN, subject, or book code/i),
      { target: { value: 'Ananya' } }
    );
    expect(screen.getByText('Clinical Pathology Essentials')).toBeInTheDocument();
    expect(screen.queryByText('Renal Dialysis Handbook')).toBeNull();

    // Click book card to open read-only detail panel
    fireEvent.click(screen.getByText('Clinical Pathology Essentials'));
    await waitFor(() => {
      expect(screen.getByText('978-0-12-345678-9')).toBeInTheDocument();
      expect(screen.getByText('MedTech Press')).toBeInTheDocument();
      expect(screen.getByText('6 available out of 10 total copies')).toBeInTheDocument();
    });
  });
});
