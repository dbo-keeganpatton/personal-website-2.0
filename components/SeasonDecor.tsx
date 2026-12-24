// Decoration for the seasonal themes. All of it is hidden unless <html> has a `data-season` (see utils/season.ts), and
// app/season.css decides what each piece looks like in each season.
export default function SeasonDecor() {
    return (
        <div aria-hidden="true">
            <div className="season-sky">
                <span className="season-fall season-fall-far" />
                <span className="season-fall season-fall-mid" />
                <span className="season-fall season-fall-near" />
                <span className="season-burst season-burst-1" />
                <span className="season-burst season-burst-2" />
                <span className="season-burst season-burst-3" />
                <span className="season-burst season-burst-4" />
            </div>
            <div className="season-garland" />
        </div>
    )
}
