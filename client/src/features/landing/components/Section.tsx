import type { ReactNode } from 'react';
import { useInView } from '../hooks';

interface SectionProps {
  id?: string;
  eyebrow?: string;
  title?: string;
  children: ReactNode;
}

export const Section: React.FC<SectionProps> = ({ id, eyebrow, title, children }) => {
  const { ref, inView } = useInView<HTMLElement>();
  return (
    <section
      className={`landing-section landing-reveal${inView ? ' landing-reveal--in' : ''}`}
      id={id}
      ref={ref}
    >
      {eyebrow ? <p className="landing-eyebrow">{eyebrow}</p> : null}
      {title ? <h2>{title}</h2> : null}
      {children}
    </section>
  );
};
