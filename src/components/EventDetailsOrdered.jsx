export function EventDetailsOrdered({ sections = [], blocks = {}, largeNames = false, names = "" }) {
  return (
    <>
      {largeNames && names ? (
        <div style={{ fontSize: 28, fontWeight: 900, marginBottom: 10 }}>{names}</div>
      ) : null}
      {sections.map((section) => {
        const node = blocks[section.id];
        if (!node) return null;
        const large = section.emphasis === "large";
        return (
          <div
            key={section.id}
            data-details-section={section.id}
            data-emphasis={large ? "large" : "normal"}
            style={large ? { fontSize: 17, outline: "2px solid #6C4DF6", outlineOffset: 2, borderRadius: 16 } : undefined}
          >
            {node}
          </div>
        );
      })}
    </>
  );
}
