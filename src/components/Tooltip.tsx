import styles from "./Tooltip.module.css";
import { Tooltip as RadixTooltip } from "radix-ui";

export interface TooltipProviderProps {
  children: React.ReactNode;
}

export const TooltipProvider = ({ children }: TooltipProviderProps) => {
  return (
    <RadixTooltip.Provider delayDuration={500}>
      {children}
    </RadixTooltip.Provider>
  );
};

export interface TooltipProps {
  text: string;
  side?: RadixTooltip.TooltipContentProps["side"];
  /** Extra class for the tooltip bubble, e.g. to allow a wider max-width. */
  className?: string;
  children: React.ReactNode;
}

export const Tooltip = ({
  text,
  side = "bottom",
  className,
  children,
}: TooltipProps) => {
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          className={
            className ? `${styles.content} ${className}` : styles.content
          }
          side={side}
          sideOffset={4}
        >
          {text}
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
};
