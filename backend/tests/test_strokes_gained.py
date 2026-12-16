import pytest

from app.services.strokes_gained import calculate_sg, calculate_shot_sg, get_expected_strokes


def test_sg_is_expected_before_minus_expected_after_minus_one():
    before = get_expected_strokes(150, "fairway")
    after = get_expected_strokes(20, "green")
    assert calculate_sg(150, "fairway", 20, "green") == pytest.approx(before - after - 1, abs=0.01)


def test_holing_out_leaves_no_strokes_after():
    before = get_expected_strokes(15, "green")
    assert calculate_sg(15, "green", 0, "green", holed=True) == pytest.approx(before - 1, abs=0.01)


def test_closer_finish_gains_more():
    assert calculate_sg(150, "fairway", 5, "green") > calculate_sg(150, "fairway", 40, "green")


@pytest.mark.parametrize("lie", ["fairway", "rough", "sand", "green"])
def test_expected_strokes_do_not_drop_sharply_with_distance(lie):
    values = [get_expected_strokes(d, lie) for d in range(5, 100, 5)]
    assert values[-1] > values[0]


def test_tee_shot_counts_as_off_the_tee_only():
    result = calculate_shot_sg(1, 1, 400, "tee", 150, "fairway")
    assert result["sg_off_tee"] == pytest.approx(result["sg_total"])
    assert result["sg_approach"] == result["sg_around_green"] == result["sg_putting"] == 0
