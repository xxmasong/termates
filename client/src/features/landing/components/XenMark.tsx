interface XenMarkProps {
  size?: number;
}

/** The Xen IT Systems mark, shared with xenitsystems.com. */
export const XenMark: React.FC<XenMarkProps> = ({ size = 28 }) => (
  <svg aria-hidden="true" className="landing-xen-mark" height={size} viewBox="0 0 48 48" width={size}>
    <path
      d="M24 1L45 12V36L24 47L3 36V12ZM9 15L16 11L24 19L32 11L39 15L30 24L39 33L32 37L24 29L16 37L9 33L18 24Z"
      fill="currentColor"
      fillRule="evenodd"
    />
  </svg>
);
