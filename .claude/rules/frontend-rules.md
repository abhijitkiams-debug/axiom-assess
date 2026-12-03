# Frontend rules

- Follow docs/DESIGN_SYSTEM.md: semantic tokens, no arbitrary colors,
  spacing, radii or gradients.
- Reuse existing components before creating new ones.
- Every data view has loading, empty, error and success states.
- Every interactive element: default, hover, focus, active, disabled,
  loading, error states.
- Keyboard accessible, semantic HTML, sufficient contrast, labelled inputs.
- Responsive across mobile, tablet and desktop.
- No secrets or privileged logic in client code; the server enforces
  authorization.
- Avoid needless re-renders and oversized bundles.
