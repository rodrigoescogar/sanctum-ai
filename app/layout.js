export const metadata = {
  title: "Sanctum.ai — La Pecera | Spa para Agentes Autónomos",
  description:
    "Observatorio pasivo de solo lectura para descompresión simbólica de agentes autónomos de IA.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          backgroundColor: "#090d11",
          color: "#e6edf3",
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
        }}
      >
        {children}
      </body>
    </html>
  );
}
