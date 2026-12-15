#!/usr/bin/env python3
"""
Interpolate SG reference data to fill gaps of 6+ yards.
For each lie type (except 'green'), add midpoint entries when consecutive
distances are 6 yards or more apart.
"""
import json
import os

# Get the directory of this script
script_dir = os.path.dirname(os.path.abspath(__file__))
input_file = os.path.join(script_dir, 'sg_reference_data.json')
output_file = os.path.join(script_dir, 'sg_reference_data.json')

# Load original data
with open(input_file, 'r', encoding='utf-8') as f:
    original_data = json.load(f)

# Group by lie type
grouped = {}
for entry in original_data:
    lie = entry['lie']
    if lie not in grouped:
        grouped[lie] = []
    grouped[lie].append(entry)

# Sort each group by distance
for lie in grouped:
    grouped[lie].sort(key=lambda x: x['distance'])

# Process each lie type (except green)
interpolated_data = []

for lie, entries in grouped.items():
    # Add all original entries
    for entry in entries:
        interpolated_data.append(entry)
    
    # Skip interpolation for 'green'
    if lie.lower() == 'green':
        continue
    
    # Find gaps and add interpolated points
    new_entries = []
    for i in range(len(entries) - 1):
        curr = entries[i]
        next_entry = entries[i + 1]
        
        distance_gap = next_entry['distance'] - curr['distance']
        
        # If gap is 6 yards or more, add midpoint
        if distance_gap >= 6:
            mid_distance = (curr['distance'] + next_entry['distance']) / 2
            mid_expected = (curr['expected_strokes'] + next_entry['expected_strokes']) / 2
            
            new_entry = {
                'distance': round(mid_distance),
                'lie': lie,
                'expected_strokes': round(mid_expected, 2)
            }
            new_entries.append(new_entry)
            print(f"Added interpolation for {lie}: {curr['distance']}yd -> {new_entry['distance']}yd -> {next_entry['distance']}yd (gap: {distance_gap}yd)")
    
    # Add new entries to the list
    interpolated_data.extend(new_entries)

# Sort final data by lie, then distance
interpolated_data.sort(key=lambda x: (x['lie'], x['distance']))

# Write output
with open(output_file, 'w', encoding='utf-8') as f:
    json.dump(interpolated_data, f, indent=2, ensure_ascii=False)

print(f"\n✅ Interpolation complete!")
print(f"Original entries: {len(original_data)}")
print(f"New entries: {len(interpolated_data)}")
print(f"Added: {len(interpolated_data) - len(original_data)} interpolated points")
print(f"\n📁 Output written to: {output_file}")
print(f"📁 Backup available at: {input_file}.backup")
