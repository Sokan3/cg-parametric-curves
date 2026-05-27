// CodeSandbox / Vite 共通設定. 特別な設定は無く, ES Module の素のままで動く.
export default {
  server: {
    port: 5173,
    host: true,
  },
  build: {
    target: "es2020",
  },
};
