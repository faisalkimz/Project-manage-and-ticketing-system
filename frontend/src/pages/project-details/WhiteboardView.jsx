
export function WhiteboardView() {
    return (
        <>
<div className="flex-1 p-4 bg-white">
                        <p className="text-xs text-[#697180] mb-2">No content yet — start drawing on the whiteboard below.</p>
                        <iframe
                            title="Project Whiteboard"
                            src="https://excalidraw.com/"
                            className="w-full h-[78vh] border border-[#E3E6EB] rounded-lg"
                        />
                    </div>
        </>
    );
}

