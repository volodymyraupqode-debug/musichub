// A consumer without Tailwind (owner decision U4): the built package and its compiled CSS on top of
// the design tokens, as an app imports them. Built for production by consumer.node.test.ts.
import '@musichub/design-tokens/tokens.css';
import '../../dist/styles.css';
import { createRoot } from 'react-dom/client';
import { Alert, Button } from '../../dist/index.js';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <>
      <Button variant="danger" size="sm">
        Consumer
      </Button>
      <Alert variant="warning" title="Consumer alert">
        Plain CSS.
      </Alert>
    </>,
  );
}
