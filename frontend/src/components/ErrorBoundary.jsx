import React from "react";
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, message: error.message || "An unexpected error occurred." };
  }
  componentDidCatch(error) {
    console.error("Application ErrorBoundary:", error);
  }
  render() {
    if (this.state.hasError) {
      return <div className="min-h-screen bg-[#FAFAFA] dark:bg-[#0F1115] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#17191E] rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 text-center space-y-4">
            <h1 className="font-display text-xl font-bold text-[#1C1C1C] dark:text-neutral-100">
              Something went wrong
            </h1>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 break-words">
              {this.state.message}
            </p>
            <button
        type="button"
        onClick={() => window.location.reload()}
        className="px-4 py-2 rounded-xl bg-brand text-white text-xs font-bold cursor-pointer"
      >
              Reload Application
            </button>
          </div>
        </div>;
    }
    return this.props.children;
  }
}
export {
  ErrorBoundary
};
