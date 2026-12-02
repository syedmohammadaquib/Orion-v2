import Image from 'next/image';
import logoImage from '../logo.png';

interface OrionLogoProps {
  className: string;
}

export function OrionLogo({ className }: OrionLogoProps) {
  return (
    <Image
      src={logoImage}
      alt=""
      aria-hidden="true"
      priority
      className={className}
      sizes="72px"
    />
  );
}
