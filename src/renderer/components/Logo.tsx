import logoImg from '../assets/logo.png';

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <img
      src={logoImg}
      alt="Labrador Cassandra"
      title="Labrador Cassandra"
      width={size}
      height={size}
      draggable={false}
      className="shrink-0 select-none object-contain transition-transform duration-200 hover:scale-105"
      style={{ width: size, height: size }}
    />
  );
}
