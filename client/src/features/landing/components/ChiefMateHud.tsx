interface ChiefMateHudProps {
  message: string;
  visible: boolean;
}
export const ChiefMateHud: React.FC<ChiefMateHudProps> = ({ message, visible }) => (
  <aside className={`team-chief-mate${visible ? ' team-chief-mate--visible' : ''}`}>
    <span>✦</span>
    {message}
  </aside>
);
