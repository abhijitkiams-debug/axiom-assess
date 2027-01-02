# DESIGN_SYSTEM.md

## 1. Design Philosophy
Define the product's visual personality.

## 2. Design References
List reference products and specific patterns to learn from.
Do not copy their identity.

## 3. Color System
- Primary
- Secondary
- Background
- Surface
- Border
- Text
- Success
- Warning
- Error

Use semantic design tokens.

## 4. Typography
- Font family
- Heading scale
- Body scale
- Font weights
- Line heights

## 5. Spacing
Define a consistent spacing scale.

## 6. Components
- Buttons
- Inputs
- Dropdowns
- Cards
- Tables
- Modals
- Navigation
- Notifications
- Charts

## 7. Layout
- Grid system
- Container widths
- Sidebar behavior
- Responsive breakpoints

The frame (release 37): search, New and the person at the top; the menu at the
left from 1024 px, with sections that open and stay as left; below that a bar of
up to four places and More. Pages that share an entry of the menu stand beside
each other as tabs. Everything in it comes from `src/lib/pages.ts`. Icons are
`src/components/Icon.tsx` (lucide, drawn lines), always beside a word. A page
inside Settings uses `SettingsPage`, which carries the way back.

## 8. Interaction States
Every interactive component must support:
- Default
- Hover
- Focus
- Active
- Disabled
- Loading
- Error

## 9. Accessibility
- Keyboard navigation
- Semantic HTML
- Contrast
- Screen reader support

## 10. Responsive Design
Define mobile, tablet and desktop behavior.

## 11. Anti-patterns
- No arbitrary gradients.
- No inconsistent border radii.
- No random spacing.
- No unnecessary animations.
- No inconsistent button sizes.
