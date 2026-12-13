import Link from "next/link";

type DashboardStatCardProps = {
  title: string;
  value: string;
  description: string;
  href: string;
};

export default function DashboardStatCard({
  title,
  value,
  description,
  href,
}: DashboardStatCardProps) {
  return (
    <Link href={href} style={styles.card}>
      <p style={styles.title}>{title}</p>

      <h2 style={styles.value}>{value}</h2>

      <p style={styles.description}>{description}</p>

      <span style={styles.link}>فتح الصفحة ←</span>
    </Link>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: {
    display: "block",
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 15,
    padding: 19,
    textDecoration: "none",
    color: "#E7EDF5",
    minWidth: 0,
  },
  title: {
    color: "#AAB6C8",
    fontSize: 14,
  },
  value: {
    color: "#00D4FF",
    fontSize: 23,
    overflowWrap: "anywhere",
  },
  description: {
    color: "#AAB6C8",
    fontSize: 13,
    lineHeight: 1.7,
  },
  link: {
    display: "inline-block",
    color: "#FF4D8D",
    fontSize: 13,
    marginTop: 8,
  },
};
