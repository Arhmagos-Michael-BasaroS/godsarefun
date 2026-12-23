import '../styles/effects.css';

/** Behind every page: two slow lights and two layers of small icons that drift past each other. Pure decoration. */
export function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <i className="backdrop__light" />
      <i className="backdrop__light backdrop__light--second" />
      <i className="backdrop__icons backdrop__icons--far" />
      <i className="backdrop__icons" />
    </div>
  );
}
