-- Correct the first-release book metadata. This replaces leftover sample-book copy.
UPDATE store_books
SET summary = 'A clear, visually structured introduction to India’s defence forces, covering the Indian Army, Indian Navy, Indian Air Force and key defence institutions.',
    contents_markdown = '## About this book\n\nUnderstanding India’s Defence Forces is a student-friendly introduction to the organisation, roles and responsibilities of India’s military services.\n\nThis 30-chapter English edition explores the Indian Army, Indian Navy and Indian Air Force, along with important defence institutions, equipment, national security concepts and the role of defence research. It is designed to support foundational learning for students preparing for NDA, CDS, AFCAT and other defence-related examinations.\n\nThe book is an educational study resource and should be read alongside current official recruitment notifications and government publications.'
WHERE slug = 'understanding-indias-defence-forces';

UPDATE store_products
SET short_description = 'A clear, visually structured introduction to India’s defence forces, covering the Indian Army, Indian Navy, Indian Air Force and key defence institutions.',
    description_markdown = '## About this book\n\nUnderstanding India’s Defence Forces is a student-friendly introduction to the organisation, roles and responsibilities of India’s military services.\n\nThis 30-chapter English edition explores the Indian Army, Indian Navy and Indian Air Force, along with important defence institutions, equipment, national security concepts and the role of defence research. It is designed to support foundational learning for students preparing for NDA, CDS, AFCAT and other defence-related examinations.\n\nThe book is an educational study resource and should be read alongside current official recruitment notifications and government publications.'
WHERE slug = 'understanding-indias-defence-forces';
