import React from "react";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  leadingIcon?: React.ReactNode;
  trailingElement?: React.ReactNode;
}

export function Input({
  className = "",
  leadingIcon,
  trailingElement,
  disabled,
  ...props
}: InputProps) {
  return (
    <div className="relative flex items-center w-full">
      {leadingIcon && (
        <span className="absolute left-3 flex items-center pointer-events-none text-slate-400">
          {leadingIcon}
        </span>
      )}
      <input
        disabled={disabled}
        className={`w-full h-9.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 ${
          leadingIcon ? "pl-9" : ""
        } ${trailingElement ? "pr-12" : ""} ${className}`}
        {...props}
      />
      {trailingElement && (
        <span className="absolute right-3 flex items-center text-slate-400">
          {trailingElement}
        </span>
      )}
    </div>
  );
}
