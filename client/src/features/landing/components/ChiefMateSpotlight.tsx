import { COPY, CHIEF_MATE_BULLETS } from '../constants';
import { ChatMock } from './ChatMock';
import { Section } from './Section';
interface ChiefMateSpotlightProps {
  children?: never;
}
export const ChiefMateSpotlight: React.FC<ChiefMateSpotlightProps> = () => (
  <Section id="chief-mate" eyebrow={COPY.chiefMate.eyebrow} title={COPY.chiefMate.title}>
    <div className="landing-chief-mate">
      <div>
        <p>{COPY.chiefMate.body}</p>
        <ul>
          {CHIEF_MATE_BULLETS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      <ChatMock />
    </div>
  </Section>
);
