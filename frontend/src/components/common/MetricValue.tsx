import React from "react";

interface MetricValueProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Forces natural left-to-right ordering for numbers paired with Latin units
 * (e.g., "870 ms", "100 Hz", "72 BPM", "98.0%", "02:15") even in Arabic RTL mode.
 */
export const MetricValue: React.FC<MetricValueProps> = ({
  children,
  className = "",
}) => {
  return (
    <span dir="ltr" className={`inline-block tabular-nums ${className}`}>
      {children}
    </span>
  );
};
