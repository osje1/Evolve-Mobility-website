function LocationDetails({ location }) {
  return (
    <div className="text-sm leading-relaxed text-ink-700">
      <p className="font-semibold text-ink-950">{location.name}</p>
      <p>{location.street}</p>
      <p>
        {location.postalCode} {location.city}
      </p>
      {location.directions && <p className="mt-2 text-ink-600">{location.directions}</p>}
    </div>
  )
}

export default LocationDetails
